import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import selfsigned from 'selfsigned';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const HTTP_PORT = Number(process.env.PORT || 4174);
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 4443);
const ENABLE_HTTPS = process.env.DISABLE_HTTPS !== '1' && process.env.MODE !== 'dev-ws';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

function getLanIps() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

// Room registry: roomId -> { host: ws|null, remotes: Set<ws>, lastState: object|null, lastReport: object|null }
const rooms = new Map();

function getRoom(roomId) {
  const clean =
    String(roomId || 'KDR1')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8) || 'KDR1';
  if (!rooms.has(clean)) {
    rooms.set(clean, { id: clean, host: null, remotes: new Set(), lastState: null, lastReport: null });
  }
  return rooms.get(clean);
}

function sendJson(ws, payload) {
  if (ws && ws.readyState === 1) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore closed socket race
    }
  }
}

function broadcastPresence(room) {
  const msg = {
    type: 'presence',
    roomId: room.id,
    hostConnected: Boolean(room.host && room.host.readyState === 1),
    remoteCount: room.remotes.size,
    serverTime: Date.now(),
  };
  if (room.host) sendJson(room.host, msg);
  for (const r of room.remotes) sendJson(r, msg);
}

function attachWsServer(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (ws) => {
    let joinedRoom = null;
    let role = 'remote';

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        sendJson(ws, {
          type: 'pong',
          id: msg.id,
          tClient: msg.tClient,
          tServer: Date.now(),
        });
        return;
      }

      if (msg.type === 'join') {
        role = msg.role === 'host' ? 'host' : 'remote';
        const room = getRoom(msg.roomId);
        if (joinedRoom && joinedRoom !== room) {
          if (joinedRoom.host === ws) joinedRoom.host = null;
          joinedRoom.remotes.delete(ws);
          broadcastPresence(joinedRoom);
        }
        joinedRoom = room;
        if (role === 'host') {
          room.host = ws;
        } else {
          room.remotes.add(ws);
        }
        sendJson(ws, {
          type: 'joined',
          roomId: room.id,
          role,
          serverTime: Date.now(),
          lastState: room.lastState,
          lastReport: room.lastReport,
        });
        broadcastPresence(room);
        return;
      }

      if (!joinedRoom) return;

      if (msg.type === 'drill:state' && role === 'host') {
        joinedRoom.lastState = msg.state;
        for (const r of joinedRoom.remotes) sendJson(r, msg);
        return;
      }

      if (msg.type === 'session:report') {
        joinedRoom.lastReport = msg.report;
        if (role === 'host') {
          for (const r of joinedRoom.remotes) sendJson(r, msg);
        } else if (joinedRoom.host) {
          sendJson(joinedRoom.host, msg);
        }
        return;
      }

      if (msg.type === 'trigger:event') {
        // Relay from remote to host (and echo latency meta to other remotes)
        const payload = { ...msg, serverRelayTime: Date.now() };
        if (joinedRoom.host && joinedRoom.host !== ws) {
          sendJson(joinedRoom.host, payload);
        }
        for (const r of joinedRoom.remotes) {
          if (r !== ws) sendJson(r, payload);
        }
        return;
      }

      if (msg.type === 'remote:command') {
        if (joinedRoom.host && joinedRoom.host !== ws) {
          sendJson(joinedRoom.host, msg);
        }
        return;
      }
    });

    ws.on('close', () => {
      if (!joinedRoom) return;
      if (joinedRoom.host === ws) joinedRoom.host = null;
      joinedRoom.remotes.delete(ws);
      broadcastPresence(joinedRoom);
      if (!joinedRoom.host && joinedRoom.remotes.size === 0) {
        setTimeout(() => {
          if (rooms.has(joinedRoom.id) && !joinedRoom.host && joinedRoom.remotes.size === 0) {
            rooms.delete(joinedRoom.id);
          }
        }, 60_000);
      }
    });
  });
  return wss;
}

function handleHttp(req, res) {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (urlObj.pathname === '/api/info') {
    const lanIps = getLanIps();
    const body = JSON.stringify({
      lanIps,
      httpPort: HTTP_PORT,
      httpsPort: ENABLE_HTTPS ? HTTPS_PORT : null,
      clientDevPort: Number(process.env.CLIENT_PORT || 5173),
      mode: process.env.MODE || 'prod',
      activeRooms: rooms.size,
      serverTime: Date.now(),
    });
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(body);
    return;
  }

  if (!fs.existsSync(DIST)) {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, service: 'kdr-12-ws', hint: 'Run npm run build for static dist' }));
    return;
  }

  let filePath = path.join(
    DIST,
    decodeURIComponent(urlObj.pathname === '/' ? '/index.html' : urlObj.pathname),
  );
  if (!filePath.startsWith(DIST)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.mp4') {
    const size = fs.statSync(filePath).size;
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    res.setHeader('Accept-Ranges', 'bytes');
    if (range) {
      const start = Number(range[1]),
        end = Math.min(size - 1, Number(range[2] || size - 1));
      if (start > end) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + size });
        res.end();
        return;
      }
      res.writeHead(206, {
        'Content-Type': 'video/mp4',
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Content-Length': end - start + 1,
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }
    res.setHeader('Content-Length', size);
  }
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' || ext === '.webmanifest' ? 'no-cache' : 'public, max-age=3600',
  });
  fs.createReadStream(filePath).pipe(res);
}

const httpServer = http.createServer(handleHttp);
attachWsServer(httpServer);

httpServer.listen(HTTP_PORT, '0.0.0.0', () => {
  const ips = getLanIps();
  console.log(`[KDR-12] HTTP  : http://localhost:${HTTP_PORT}`);
  if (ips.length > 0) {
    console.log(`[KDR-12] LAN   : http://${ips[0]}:${HTTP_PORT}`);
  }
});

if (ENABLE_HTTPS) {
  try {
    const ips = getLanIps();
    const altNames = [
      { type: 2, value: 'localhost' },
      { type: 7, ip: '127.0.0.1' },
      ...ips.map((ip) => ({ type: 7, ip })),
    ];
    const pems = selfsigned.generate([{ name: 'commonName', value: 'KDR-12 Local' }], {
      days: 365,
      keySize: 2048,
      extensions: [{ name: 'subjectAltName', altNames }],
    });
    const httpsServer = https.createServer({ key: pems.private, cert: pems.cert }, handleHttp);
    attachWsServer(httpsServer);
    httpsServer.listen(HTTPS_PORT, '0.0.0.0', () => {
      console.log(`[KDR-12] HTTPS : https://localhost:${HTTPS_PORT} (iOS/Android mikrofon + PWA)`);
      if (ips.length > 0) {
        console.log(`[KDR-12] LAN S : https://${ips[0]}:${HTTPS_PORT}/?role=remote`);
      }
    });
  } catch (err) {
    console.warn('[KDR-12] HTTPS oluşturulamadı, sadece HTTP çalışacak:', err?.message || err);
  }
}
