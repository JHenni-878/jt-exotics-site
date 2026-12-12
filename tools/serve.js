#!/usr/bin/env node
/* Local preview server. Behaves like GitHub Pages where it matters:
 *   - a folder answers with its index.html, and /folder redirects to /folder/
 *   - an unknown address answers with 404.html and status 404, at any depth
 *   - nothing is cached, so a reload always shows the file on disk
 * Usage: node tools/serve.js [port]      (default 8765, this machine only)
 */
'use strict'
const http = require('http')
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const PORT = Number(process.argv[2]) || 8765
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.map': 'application/json',
  '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.avif': 'image/avif', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.xml': 'application/xml',
}

function plain(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(text)
}

function sendFile(req, res, file, status) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      if (status === 404) return plain(res, 404, 'Not found')
      return sendFile(req, res, path.join(ROOT, '404.html'), 404)
    }
    res.writeHead(status, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': 'no-store',
    })
    if (req.method === 'HEAD') return res.end()
    const stream = fs.createReadStream(file)
    stream.on('error', () => res.destroy())
    stream.pipe(res)
  })
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return plain(res, 405, 'Method not allowed')
  let url, pathname
  try {
    url = new URL(req.url, 'http://localhost')
    pathname = decodeURIComponent(url.pathname)
  } catch (e) {
    return plain(res, 400, 'Bad request')
  }
  const full = path.join(ROOT, pathname)
  const inside = full === ROOT || full.startsWith(ROOT + path.sep)
  const hidden = pathname.split('/').some(part => part.startsWith('.') && part.length > 1)
  if (!inside || hidden || pathname.includes('\0')) return sendFile(req, res, path.join(ROOT, '404.html'), 404)
  fs.stat(full, (err, st) => {
    if (!err && st.isDirectory()) {
      if (!pathname.endsWith('/')) {
        res.writeHead(301, { Location: url.pathname + '/' + url.search, 'Cache-Control': 'no-store' })
        return res.end()
      }
      return sendFile(req, res, path.join(full, 'index.html'), 200)
    }
    if (!err && st.isFile()) return sendFile(req, res, full, 200)
    sendFile(req, res, path.join(ROOT, '404.html'), 404)
  })
})

server.on('error', err => {
  console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Stop the other preview server first.` : String(err))
  process.exit(1)
})
server.listen(PORT, '127.0.0.1', () => console.log(`JT Exotics preview: http://127.0.0.1:${PORT}/`))
