// Saaf Home service. TizenBrew runs this inside its own background service (ES5 for old Node).
'use strict';
var http = require('http');
var url = require('url');
var fs = require('fs');
var icons = {};

function send(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
function list(res) {
  tizen.application.getAppsInfo(function (all) {
    try {
      var out = [];
      all.forEach(function (a) {
        if (a.show === false) return;
        if (a.iconPath) icons[a.id] = String(a.iconPath).replace('file://', '');
        out.push({ id: a.id, name: a.name, icon: !!a.iconPath });
      });
      send(res, 200, { ok: true, apps: out });
    } catch (e) { send(res, 500, { ok: false, error: String(e.message || e) }); }
  }, function (e) { send(res, 500, { ok: false, error: e.message }); });
}
function icon(res, id) {
  var p = icons.hasOwnProperty(id) && icons[id];
  if (!p) return send(res, 404, { ok: false });
  fs.readFile(p, function (err, data) {
    if (err) return send(res, 404, { ok: false });
    res.writeHead(200, { 'Content-Type': /\.jpe?g$/i.test(p) ? 'image/jpeg' : 'image/png', 'Cache-Control': 'max-age=86400' });
    res.end(data);
  });
}
// Second way to open an app: the TV's own local API.
function tvApi(res, id, why) {
  var done = false;
  function end(ok) { if (!done) { done = true; send(res, 200, { ok: ok, error: ok ? '' : why }); } }
  var req = http.request({ host: '127.0.0.1', port: 8001, method: 'POST', path: '/api/v2/applications/' + encodeURIComponent(id) }, function (r) {
    r.resume(); end(r.statusCode === 200);
  });
  req.on('error', function () { end(false); });
  req.setTimeout(4000, function () { req.abort(); end(false); });
  req.end();
}
function stats(res) {
  var out = { ok: true, ram: null, disk: null };
  try { var t = tizen.systeminfo.getTotalMemory(), a = tizen.systeminfo.getAvailableMemory(); out.ram = Math.round((t - a) * 100 / t); } catch (e) {}
  try {
    tizen.systeminfo.getPropertyValue('STORAGE', function (s) {
      var u = s.units && s.units[0];
      if (u && u.capacity) out.disk = Math.round((u.capacity - u.availableCapacity) * 100 / u.capacity);
      send(res, 200, out);
    }, function () { send(res, 200, out); });
  } catch (e) { send(res, 200, out); }
}
function launch(res, id) {
  try {
    tizen.application.launch(id, function () { send(res, 200, { ok: true }); }, function (e) { tvApi(res, id, e.message); });
  } catch (e) { tvApi(res, id, String(e.message || e)); }
}
var server = http.createServer(function (req, res) {
  try {
    var q = url.parse(req.url, true);
    // Only this TV's TizenBrew pages may ask.
    var from = req.headers.origin || req.headers.referer || '';
    if (from && !/^http:\/\/(127\.0\.0\.1|localhost):8081/.test(from)) return send(res, 403, { ok: false });
    if (q.pathname === '/stats') return stats(res);
    if (q.pathname === '/apps') return list(res);
    if (q.pathname === '/icon') return icon(res, String(q.query.id));
    if (q.pathname === '/launch') return launch(res, String(q.query.id));
    send(res, 404, { ok: false });
  } catch (e) { send(res, 500, { ok: false, error: String(e.message || e) }); }
});
server.on('error', function (e) { console.log('saaf-home: ' + e.message); });
server.listen(8095, '127.0.0.1');
