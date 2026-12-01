## 2026-11-24

### Rooms are for friends and AI teammates

- Find Teammates, Solo Matchmaking, the public room browser and cross-server play are gone.
- Create a {term:同盟模拟} or {term:大同盟} room and invite friends with the {term:同盟密钥}; AI teammates still fill empty seats.
- Before: strangers could be matched into a room, and rooms from other machines appeared in a public browser.
- Playing with friends on the same network, room keys, invite links, spectator seats and reconnect after a dropped connection are unchanged.

### Stage setup reroll

- {term:大同盟} rooms open to anyone with the key still cannot reroll the stage setup. A room that was ever open stays that way, even after it is locked again; private rooms and {term:独立模拟} keep the reroll.

Kind: player

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | −0.0005 / −0.0001 MB/s (−0.04 / −0.01 GB/day) [unverified] | −0.002 / −0.0005 MB/s [unverified] |
| Bandwidth out / in, per room (4 players) | −0.002 / −0.0004 MB/s [unverified] | −0.008 / −0.002 MB/s [unverified] |
| Bandwidth out / in, 300 players | −0.15 / −0.03 MB/s (−13 / −3 GB/day) [unverified] | −0.6 / −0.15 MB/s [unverified] |
| Server CPU | −0.2 % of one core [unverified] | −1 % of one core [unverified] |
| Memory | −1 MB [unverified] | −4 MB [unverified] |
| Disk | 0 MB/day [src: no file writes added] | 0 MB/day |
| Bot budget | 0 ms/round [src: no bot code changed] | 0 ms/round |

- Cap: the removed periodic frames (queue state, room list, region counts and relay sync) are no longer encoded, queued or sent; the remaining `sys.online` frame still goes to a socket at most once per refresh interval [src: server/presence.js].
- Estimated from the deleted message handlers, not measured with the dev traffic meter; the numbers are the traffic this build no longer produces.

News:

- point: Find Teammates, Solo Matchmaking and the room browser are gone; create a room and invite friends with the {term:同盟密钥}
  zh: 已移除搜寻队友、单人匹配和房间列表；现在请创建房间并用{term:同盟密钥}邀请好友
  ja: 「同盟者を探す」「ソロマッチング」「ルーム一覧」は廃止されました。部屋を作って{term:同盟密钥}で友達を招待してください
  ko: 파티 매칭, 솔로 매칭, 방 목록이 제거되었습니다. 방을 만들고 {term:同盟密钥}로 친구를 초대하세요
  zh-TW: 已移除搜尋隊友、單人匹配和房間列表；現在請建立房間並用{term:同盟密钥}邀請好友
- point: {term:独立模拟}, AI teammates, LAN play, room keys and reconnect are unchanged
  zh: {term:独立模拟}、AI 队友、局域网游玩、房间密钥和断线重连保持不变
  ja: {term:独立模拟}、AI 同盟者、LAN プレイ、部屋のキーと再接続は変更ありません
  ko: {term:独立模拟}, AI 팀원, LAN 플레이, 방 키와 재연결은 변경되지 않습니다
  zh-TW: {term:独立模拟}、AI 隊友、區域網路遊玩、房間密鑰與斷線重連保持不變
