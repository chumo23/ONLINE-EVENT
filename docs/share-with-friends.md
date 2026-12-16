# 用 cloudflared 让朋友连进来测试

镜头和麦克风只能在 https 或 localhost 下使用，所以给朋友的链接必须是 https。
cloudflared 的 Quick Tunnel 会给你一个临时的 `https://<随机>.trycloudflare.com` 网址，
把它转到你电脑上的本地服务器。不需要 Cloudflare 帐号。

浏览器只连一个网址：Vite 会把 `/colyseus`（多人同步）和 `/api`（REST）转给后端，
所以只要开**一条**隧道。

## 步骤

1. 在项目根目录启动给朋友用的版本（打包过，经隧道载入比开发模式快很多）：

   ```powershell
   pnpm share
   ```

   看到 `Local: http://localhost:4173/` 和 `[game] Colyseus listening on :2567` 就好了。
   （如果 `pnpm dev` 还开着，先关掉，否则 2567 端口会冲突。）

2. 另开一个 PowerShell，开隧道：

   ```powershell
   cloudflared tunnel --url http://localhost:4173
   ```

   几秒后会印出一个框，里面有 `https://xxxx-xxxx.trycloudflare.com`。

3. 把这个网址传给朋友。你自己也可以用同一个网址或 http://localhost:4173 进入。

4. 测完在两个视窗按 `Ctrl+C` 关掉。隧道一关，网址就失效；每次开都是新的网址。

## 只是自己测、要改代码马上看到效果

开发模式也可以开隧道（会热更新，但第一次载入较慢）：

```powershell
pnpm dev
```

```powershell
cloudflared tunnel --url http://localhost:5173
```

## 注意

- **语音视频经隧道不能用**：隧道只转网页和 WebSocket，LiveKit 的声音和画面走 WebRTC（UDP），朋友的浏览器连不到你电脑上的 LiveKit。朋友能看到大家走动，但 HUD 会显示"语音不可用"。要和朋友语音视频，需要阶段 8 的正式部署（LiveKit 放在有公网地址的服务器，或用 LiveKit Cloud）。

- 网址是公开的：任何拿到网址的人都能进来，隧道开着的期间你的电脑在提供服务。测完就关。
- Quick Tunnel 是 Cloudflare 的免费测试服务，没有稳定性保证，不适合正式活动（阶段 8 会写正式部署）。
- 朋友那边打不开时：确认你的两个视窗都还开着；在 cloudflared 视窗看有没有错误；
  浏览器显示 "Blocked request. This host is not allowed" 代表 `vite.config.ts` 的 `allowedHosts` 没包含该网域。
