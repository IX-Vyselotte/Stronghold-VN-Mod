import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.zip.*;

/**
 * Deterministic APK packer for the offline WebView build.
 *
 * Usage:
 *   ApkPacker <root> <out>                              (legacy: one already-merged tree)
 *   ApkPacker --base <nativeRoot> --assets <webRoot> --out <out>
 *
 * The second form avoids copying the native base and the whole staged asset tree into a third tree before packing.
 * The base tree keeps its DEX/manifest/resources; its `assets/` and `META-INF/` are replaced by the staged `assets/`.
 * Entry order is identical to the old merged package: sorted base files, then sorted staged assets.
 *
 * The staged tree has ~24k small media files. Reading them one at a time dominates export time, so a small pool
 * prefetches the next few files while the ZIP stream writes them in the original, deterministic order.
 */
public class ApkPacker {
  // Already-compressed media/fonts/Spine binaries: deflating them again costs minutes and saves almost nothing.
  // They are still CRC-checked and 4-byte aligned by zipalign; text, DEX and small data files stay deflated.
  private static final Set<String> STORED_EXT = Set.of(
      "mp3", "ogg", "m4a", "mp4", "png", "jpg", "jpeg", "webp", "gif",
      "skel", "woff", "woff2", "ttf", "otf"
  );
  private static final int PREFETCH = 8;
  // name -> {size, CRC32}, written by build-android-local.cjs while it copies changed staged files.
  private static final Map<String, long[]> CRC_CACHE = new HashMap<>();

  private static class Entry {
    final Path file;
    final String name;

    Entry(Path root, Path file) {
      this.file = file;
      this.name = root.relativize(file).toString().replace(File.separatorChar, '/');
    }
  }

  public static void main(String[] args) throws Exception {
    Path base = null;
    Path assets = null;
    Path single = null;
    Path out = null;
    for (int i = 0; i < args.length; i++) {
      switch (args[i]) {
        case "--base": base = Paths.get(args[++i]); break;
        case "--assets": assets = Paths.get(args[++i]); break;
        case "--crc": loadCrc(Paths.get(args[++i])); break;
        case "--out": out = Paths.get(args[++i]); break;
        default:
          if (single == null) single = Paths.get(args[i]);
          else if (out == null) out = Paths.get(args[i]);
          else throw new IllegalArgumentException("unexpected argument: " + args[i]);
      }
    }
    if (out == null) throw new IllegalArgumentException("missing output APK path");
    if (single != null) {
      if (base != null || assets != null) throw new IllegalArgumentException("mix of single-root and overlay arguments");
      base = single;
    } else if (base == null || assets == null) {
      throw new IllegalArgumentException("both --base and --assets are required");
    }
    if (base.equals(assets)) throw new IllegalArgumentException("native base and staged assets must differ");

    List<Entry> files = new ArrayList<>();
    collect(base, files, true);
    if (assets != null) collect(assets, files, false);

    // Fixed ZIP timestamps keep repeated exports byte-identical. ZIP cannot represent dates before 1980.
    long zipTime = 315532800000L; // 1980-01-01T00:00:00Z
    String epoch = System.getenv("SOURCE_DATE_EPOCH");
    if (epoch != null && !epoch.trim().isEmpty()) {
      try { zipTime = Math.max(zipTime, Long.parseLong(epoch.trim()) * 1000L); }
      catch (NumberFormatException ignored) { }
    }

    int total = files.size();
    int threads = Math.min(PREFETCH, Math.max(2, Runtime.getRuntime().availableProcessors()));
    ExecutorService readers = Executors.newFixedThreadPool(threads);
    List<Future<byte[]>> pending = new ArrayList<>(PREFETCH);
    int next = 0;
    for (; next < Math.min(PREFETCH, total); next++) {
      final int index = next;
      pending.add(readers.submit(() -> Files.readAllBytes(files.get(index).file)));
    }
    try (ZipOutputStream zip = new ZipOutputStream(new BufferedOutputStream(Files.newOutputStream(out), 1 << 20))) {
      zip.setLevel(6);
      for (int i = 0; i < total; i++) {
        byte[] data = pending.remove(0).get(); // futures stay in entry order
        if (next < total) {
          final int index = next++;
          pending.add(readers.submit(() -> Files.readAllBytes(files.get(index).file)));
        }
        Entry e = files.get(i);
        String lower = e.name.toLowerCase(Locale.ROOT);
        int dot = lower.lastIndexOf('.');
        String ext = dot < 0 ? "" : lower.substring(dot + 1);
        boolean stored = e.name.equals("resources.arsc") || STORED_EXT.contains(ext);
        ZipEntry entry = new ZipEntry(e.name);
        entry.setTime(zipTime);
        if (stored) {
          long[] cached = CRC_CACHE.get(e.name);
          long crcValue;
          if (cached != null && cached[0] == data.length) {
            crcValue = cached[1];
          } else {
            CRC32 crc = new CRC32();
            crc.update(data);
            crcValue = crc.getValue();
          }
          entry.setMethod(ZipEntry.STORED);
          entry.setSize(data.length);
          entry.setCompressedSize(data.length);
          entry.setCrc(crcValue);
        } else {
          entry.setMethod(ZipEntry.DEFLATED);
        }
        zip.putNextEntry(entry);
        zip.write(data);
        zip.closeEntry();
        if ((i + 1) % 512 == 0 || i + 1 == total) {
          System.out.println("PACK_PROGRESS " + (i + 1) + " " + total + " " + ((i + 1) * 100 / total));
        }
      }
    } finally {
      readers.shutdownNow();
    }
    System.out.println("packed " + total + " files into " + out);
  }

  private static void loadCrc(Path file) throws IOException {
    if (!Files.exists(file)) return;
    for (String line : Files.readAllLines(file)) {
      String[] parts = line.split("\\t", -1);
      if (parts.length != 3) continue;
      String[] value = parts[2].split(":", -1);
      if (value.length != 2) continue;
      try {
        CRC_CACHE.put(parts[0], new long[] { Long.parseLong(parts[1]), Long.parseLong(value[1]) });
      } catch (NumberFormatException ignored) { }
    }
  }

  private static void collect(Path root, List<Entry> out, boolean nativeBase) throws IOException {
    List<Path> found = new ArrayList<>();
    try (var walk = Files.walk(root)) {
      walk.filter(Files::isRegularFile).sorted(Comparator.comparing(p -> root.relativize(p).toString())).forEach(found::add);
    }
    for (Path p : found) {
      String top = root.relativize(p).toString().replace(File.separatorChar, '/');
      if (nativeBase && (top.startsWith("assets/") || top.startsWith("META-INF/"))) continue;
      out.add(new Entry(root, p));
    }
  }
}
