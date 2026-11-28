'use strict';

var http = require('http');
var fs = require('fs');
var path = require('path');
var url = require('url');

var PORT = process.env.PORT || 3000;
var DATA_FILE = path.join(__dirname, 'data', 'store.json');
var PUBLIC_DIR = path.join(__dirname, 'public');

var sseClients = [];

var MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.csv': 'text/csv; charset=utf-8'
};

function ensureStore() {
  var dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({
      cafeName: "Chilli Bistro",
      cafeTagline: "Fresh Flavors, Spiced Perfection",
      cafeAddress: "SCO 42, Sector 14, Main Market, City Hub",
      gstin: "07AAAAA0000A1Z5",
      contactNumber: "7018100687",
      tables: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15],
      menu: [],
      orders: [],
      settings: {
        gstPercent: 5,
        happyHourDiscount: 0,
        happyHourActive: false,
        offerBannerUrl: ""
      }
    }, null, 2));
  }
}

function readStore() {
  ensureStore();
  var raw = fs.readFileSync(DATA_FILE, 'utf8');
  return JSON.parse(raw);
}

function writeStore(store) {
  ensureStore();
  fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2));
}

function broadcastEvent(eventName, payload) {
  var data = 'event: ' + eventName + '\ndata: ' + JSON.stringify(payload) + '\n\n';
  for (var i = sseClients.length - 1; i >= 0; i--) {
    try {
      sseClients[i].res.write(data);
    } catch (e) {
      sseClients.splice(i, 1);
    }
  }
}

function sendJson(res, statusCode, obj) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(obj));
}

function readBody(req, callback) {
  var body = '';
  req.on('data', function (chunk) {
    body += chunk.toString();
    if (body.length > 5e6) { // 5MB limit for CSV / image base64
      req.connection.destroy();
    }
  });
  req.on('end', function () {
    if (!body) return callback(null, {});
    try {
      callback(null, JSON.parse(body));
    } catch (err) {
      callback(null, { raw: body });
    }
  });
}

function serveFile(res, filePath) {
  fs.readFile(filePath, function (err, content) {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }
    var ext = path.extname(filePath).toLowerCase();
    var mime = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=3600'
    });
    res.end(content);
  });
}

function computeDiscountedPrice(price, offerPercent, happyHourDiscount) {
  var p = Number(price) || 0;
  var pct = (Number(offerPercent) || 0) + (Number(happyHourDiscount) || 0);
  if (pct <= 0) return p;
  if (pct > 90) pct = 90;
  return Math.round(p * (1 - pct / 100));
}

var server = http.createServer(function (req, res) {
  var parsedUrl = url.parse(req.url, true);
  var pathname = parsedUrl.pathname;
  var method = req.method;

  // Root isolation portal
  if (pathname === '/' && method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(
      '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Chilli Bistro Automation</title>' +
      '<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0d0e12;color:#f9f7f4;font-family:system-ui,sans-serif;text-align:center;padding:24px;}' +
      '.box{max-width:480px;padding:40px 32px;border-radius:20px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.12);box-shadow:0 20px 40px rgba(0,0,0,0.5);}' +
      'img{width:70px;height:70px;border-radius:50%;margin-bottom:16px;border:2px solid #f09236;}' +
      'h1{margin:0 0 8px;font-size:1.5rem;font-weight:700;color:#ff5252;}p{margin:0;color:#d0c8be;line-height:1.6;font-size:0.95rem;}</style></head>' +
      '<body><div class="box"><img src="/images/chilli-bistro-logo.png" alt="Chilli Bistro" />' +
      '<h1>CHILLI BISTRO</h1><p>Strictly Isolated Station Architecture.<br/>Scan a Table QR code for Customer Ordering or open your authorized station URL directly.</p>' +
      '</div></body></html>'
    );
  }

  // 3 Distinct Isolated Role Pages
  if ((pathname === '/customer' || pathname === '/menu' || pathname === '/order') && method === 'GET') {
    return serveFile(res, path.join(PUBLIC_DIR, 'customer.html'));
  }
  if (pathname === '/kitchen' && method === 'GET') {
    return serveFile(res, path.join(PUBLIC_DIR, 'kitchen.html'));
  }
  if (pathname === '/manager' && method === 'GET') {
    return serveFile(res, path.join(PUBLIC_DIR, 'manager.html'));
  }

  // Static Assets
  if ((pathname.indexOf('/shared/') === 0 || pathname.indexOf('/images/') === 0 || pathname.indexOf('/data/') === 0) && method === 'GET') {
    var safePath = path.normalize(pathname).replace(/^(\.\.[\/\\])+/, '');
    var fullPath = path.join(pathname.indexOf('/data/') === 0 ? __dirname : PUBLIC_DIR, safePath);
    return serveFile(res, fullPath);
  }

  // Real-time Event Stream (SSE)
  if (pathname === '/api/events' && method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive'
    });
    res.write('event: connected\ndata: {"ok":true,"cafe":"Chilli Bistro"}\n\n');
    var client = { id: Date.now() + '-' + Math.random(), res: res };
    sseClients.push(client);
    req.on('close', function () {
      for (var i = sseClients.length - 1; i >= 0; i--) {
        if (sseClients[i].id === client.id) {
          sseClients.splice(i, 1);
          break;
        }
      }
    });
    return;
  }

  // GET Menu & Tables & Info
  if (pathname === '/api/menu' && method === 'GET') {
    var store = readStore();
    return sendJson(res, 200, {
      cafeName: store.cafeName || "Chilli Bistro",
      cafeTagline: store.cafeTagline || "",
      cafeAddress: store.cafeAddress || "",
      gstin: store.gstin || "",
      contactNumber: store.contactNumber || "",
      tables: store.tables,
      menu: store.menu,
      settings: store.settings || {}
    });
  }

  // Manager: Login Verification
  if (pathname === '/api/manager/login' && method === 'POST') {
    return readBody(req, function (err, body) {
      if (err || !body) return sendJson(res, 400, { error: 'Invalid payload' });
      var store = readStore();
      var expectedId = (store.settings && store.settings.managerLoginId) || 'admin';
      var expectedPass = (store.settings && store.settings.managerPassword) || 'chillibistro';
      var loginId = String(body.loginId || '').trim();
      var password = String(body.password || '');
      if (loginId === expectedId && password === expectedPass) {
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 401, { error: 'Invalid Login ID or Password' });
    });
  }

  // Manager: Update Settings (GST, Happy Hour, Offer Banner)
  if (pathname === '/api/manager/settings' && method === 'POST') {
    return readBody(req, function (err, body) {
      if (err) return sendJson(res, 400, { error: 'Invalid JSON' });
      var store = readStore();
      store.settings = store.settings || {};
      if (body.gstPercent !== undefined) store.settings.gstPercent = Number(body.gstPercent) || 0;
      if (body.happyHourDiscount !== undefined) store.settings.happyHourDiscount = Number(body.happyHourDiscount) || 0;
      if (body.happyHourActive !== undefined) store.settings.happyHourActive = Boolean(body.happyHourActive);
      if (body.offerBannerUrl !== undefined) store.settings.offerBannerUrl = String(body.offerBannerUrl || '').trim();
      writeStore(store);
      broadcastEvent('settings_updated', { settings: store.settings });
      return sendJson(res, 200, { settings: store.settings });
    });
  }

  // Manager: Instant 86 Availability Toggle
  if (pathname.indexOf('/api/manager/items/') === 0 && pathname.indexOf('/toggle-availability') > -1 && method === 'POST') {
    var itemId = pathname.replace('/api/manager/items/', '').replace('/toggle-availability', '').trim();
    var store = readStore();
    var found = null;
    for (var i = 0; i < store.menu.length; i++) {
      if (store.menu[i].id === itemId) {
        store.menu[i].available = !store.menu[i].available;
        found = store.menu[i];
        break;
      }
    }
    if (!found) return sendJson(res, 404, { error: 'Item not found' });
    writeStore(store);
    broadcastEvent('menu_updated', { menu: store.menu });
    return sendJson(res, 200, { item: found, menu: store.menu });
  }

  // Manager: Add Menu Item
  if (pathname === '/api/manager/items' && method === 'POST') {
    return readBody(req, function (err, body) {
      if (err) return sendJson(res, 400, { error: 'Invalid JSON' });
      if (!body.name || body.price === undefined) {
        return sendJson(res, 400, { error: 'Item name and price are required' });
      }
      var store = readStore();
      var newItem = {
        id: 'CB-' + String(Date.now()).slice(-5),
        name: String(body.name).trim(),
        category: String(body.category || 'Special').trim(),
        subCategory: String(body.subCategory || '').trim(),
        isVeg: body.isVeg === true || body.isVeg === 'true' || body.isVeg === 'VEG',
        price: Number(body.price) || 0,
        priceHalf: body.priceHalf ? Number(body.priceHalf) : null,
        offerPercent: Number(body.offerPercent) || 0,
        offerText: String(body.offerText || '').trim(),
        description: String(body.description || '').trim(),
        tag: String(body.tag || '').trim(),
        imageUrl: String(body.imageUrl || '').trim(),
        available: body.available !== false
      };
      store.menu.push(newItem);
      writeStore(store);
      broadcastEvent('menu_updated', { menu: store.menu });
      return sendJson(res, 201, { item: newItem, menu: store.menu });
    });
  }

  // Manager: Edit / Delete Menu Item
  if (pathname.indexOf('/api/manager/items/') === 0 && pathname.indexOf('/toggle-availability') === -1) {
    var itemId = pathname.replace('/api/manager/items/', '').trim();
    if (method === 'PUT') {
      return readBody(req, function (err, body) {
        if (err) return sendJson(res, 400, { error: 'Invalid JSON' });
        var store = readStore();
        var found = null;
        for (var i = 0; i < store.menu.length; i++) {
          if (store.menu[i].id === itemId) {
            if (body.name !== undefined) store.menu[i].name = String(body.name).trim();
            if (body.category !== undefined) store.menu[i].category = String(body.category).trim();
            if (body.subCategory !== undefined) store.menu[i].subCategory = String(body.subCategory).trim();
            if (body.isVeg !== undefined) store.menu[i].isVeg = Boolean(body.isVeg);
            if (body.price !== undefined) store.menu[i].price = Number(body.price) || 0;
            if (body.priceHalf !== undefined) store.menu[i].priceHalf = body.priceHalf ? Number(body.priceHalf) : null;
            if (body.offerPercent !== undefined) store.menu[i].offerPercent = Number(body.offerPercent) || 0;
            if (body.offerText !== undefined) store.menu[i].offerText = String(body.offerText).trim();
            if (body.description !== undefined) store.menu[i].description = String(body.description).trim();
            if (body.tag !== undefined) store.menu[i].tag = String(body.tag).trim();
            if (body.imageUrl !== undefined) store.menu[i].imageUrl = String(body.imageUrl).trim();
            if (body.available !== undefined) store.menu[i].available = Boolean(body.available);
            found = store.menu[i];
            break;
          }
        }
        if (!found) return sendJson(res, 404, { error: 'Item not found' });
        writeStore(store);
        broadcastEvent('menu_updated', { menu: store.menu });
        return sendJson(res, 200, { item: found, menu: store.menu });
      });
    }
    if (method === 'DELETE') {
      var store = readStore();
      var beforeLen = store.menu.length;
      store.menu = store.menu.filter(function (it) { return it.id !== itemId; });
      if (store.menu.length === beforeLen) {
        return sendJson(res, 404, { error: 'Item not found' });
      }
      writeStore(store);
      broadcastEvent('menu_updated', { menu: store.menu });
      return sendJson(res, 200, { ok: true, menu: store.menu });
    }
  }

  // Manager: Import Menu via CSV
  if (pathname === '/api/manager/menu/import-csv' && method === 'POST') {
    return readBody(req, function (err, body) {
      if (err) return sendJson(res, 400, { error: 'Invalid payload' });
      var csvText = body.csvText || body.raw || '';
      if (!csvText) return sendJson(res, 400, { error: 'CSV content is empty' });
      
      var lines = csvText.split(/\r?\n/).filter(function (l) { return l.trim().length > 0; });
      if (lines.length < 2) return sendJson(res, 400, { error: 'CSV has no data rows' });

      var store = readStore();
      // Save backup of menu before CSV import so Manager can Undo CSV changes
      store.lastMenuBackup = JSON.parse(JSON.stringify(store.menu || []));
      var importedCount = 0;
      // MERGE mode: keep existing items, only add items whose name doesn't already exist
      // This prevents wiping the menu when uploading a partial CSV with new items
      var existingNames = {};
      store.menu.forEach(function (it) { existingNames[it.name.toLowerCase().trim()] = true; });

      // Expect: Name, Category, SubCategory, IsVeg, Price, HalfPrice, OfferPercent, Description
      // Skip header
      for (var i = 1; i < lines.length; i++) {
        var row = lines[i].split(',');
        if (row.length >= 4) {
          var name = row[0].trim();
          var category = row[1].trim() || 'Specials';
          var subCategory = (row[2] || '').trim();
          var isVeg = (row[3] || '').toUpperCase().indexOf('VEG') > -1 && (row[3] || '').toUpperCase().indexOf('NON') === -1;
          var price = Number(row[4]) || 100;
          var priceHalf = row[5] ? (Number(row[5]) || null) : null;
          var offerPercent = row[6] ? (Number(row[6]) || 0) : 0;
          var desc = (row[7] || '').trim();

          if (name) {
            // Skip if item with same name already exists (merge mode — no duplicates)
            if (existingNames[name.toLowerCase()]) { continue; }
            existingNames[name.toLowerCase()] = true;
            store.menu.push({
              id: 'CB-' + String(Date.now() + i).slice(-5),
              name: name,
              category: category,
              subCategory: subCategory,
              isVeg: isVeg,
              price: price,
              priceHalf: priceHalf,
              offerPercent: offerPercent,
              offerText: offerPercent > 0 ? (offerPercent + '% Off') : '',
              description: desc,
              tag: '',
              available: true
            });
            importedCount++;
          }
        }
      }

      writeStore(store);
      broadcastEvent('menu_updated', { menu: store.menu });
      return sendJson(res, 200, { ok: true, importedCount: importedCount, totalItems: store.menu.length });
    });
  }

  // Manager: Undo Last CSV Import (restore menu snapshot from before last CSV upload)
  if (pathname === '/api/manager/menu/undo-csv' && method === 'POST') {
    var store = readStore();
    if (!Array.isArray(store.lastMenuBackup) || store.lastMenuBackup.length === 0) {
      return sendJson(res, 400, { error: 'No recent CSV import backup available to undo.' });
    }
    var currentMenu = store.menu || [];
    store.menu = JSON.parse(JSON.stringify(store.lastMenuBackup));
    store.lastMenuBackup = null;
    store.redoMenuBackup = currentMenu;
    writeStore(store);
    broadcastEvent('menu_updated', { menu: store.menu });
    return sendJson(res, 200, { ok: true, totalItems: store.menu.length });
  }

  // Manager: Reset Menu to Original Chilli Bistro Catalog
  if (pathname === '/api/manager/menu/reset-original' && method === 'POST') {
    var origPath = path.join(__dirname, 'data', 'original_menu.json');
    if (!fs.existsSync(origPath)) {
      return sendJson(res, 500, { error: 'Original menu backup file not found.' });
    }
    var origMenu = JSON.parse(fs.readFileSync(origPath, 'utf8'));
    var store = readStore();
    store.lastMenuBackup = JSON.parse(JSON.stringify(store.menu || []));
    store.menu = origMenu;
    writeStore(store);
    broadcastEvent('menu_updated', { menu: store.menu });
    return sendJson(res, 200, { ok: true, totalItems: store.menu.length });
  }

  // Manager: Export GST & Accounting Ledgers as Decorative Excel (.xls)
  if ((pathname === '/api/manager/export/accounting-xls' || pathname === '/api/manager/export/accounting-csv') && method === 'GET') {
    var store = readStore();
    var gstRate = (store.settings && store.settings.gstPercent) || 5;
    var totalGross = 0, totalGst = 0, totalNet = 0;

    var rowsHtml = '';
    (store.orders || []).forEach(function (o, idx) {
      var sub = Number(o.subtotal) || Number(o.totalAmount) || 0;
      var gst = Number(o.gstAmount) || Math.round(sub * (gstRate / 100));
      var grand = Number(o.totalAmount) || (sub + gst);
      var itemsCount = (o.items || []).reduce(function (sum, it) { return sum + it.qty; }, 0);
      totalNet += sub;
      totalGst += gst;
      totalGross += grand;
      var bg = idx % 2 === 0 ? '#FFFFFF' : '#FFF8F3';

      rowsHtml +=
        '<tr style="background:' + bg + ';">' +
          '<td style="border:1px solid #D9C3B0;padding:6px;">' + (o.voucherNumber || o.id) + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;">' + o.id + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;">' + new Date(o.createdAt).toLocaleString() + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;text-align:center;">Table ' + o.tableNumber + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;">' + (o.customerName || 'Walk-in') + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;">' + (o.contactNumber || '') + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;text-align:center;">' + itemsCount + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;text-align:right;">&#8377;' + sub + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;text-align:right;">&#8377;' + gst + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;text-align:right;font-weight:bold;">&#8377;' + grand + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;text-align:center;">' + (o.paymentMode || 'Counter') + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;text-align:center;font-weight:bold;color:#1E7E34;">' + o.status.toUpperCase() + '</td>' +
        '</tr>';
    });

    if (!rowsHtml) {
      rowsHtml = '<tr><td colspan="12" style="border:1px solid #D9C3B0;padding:12px;text-align:center;color:#666;">No orders recorded yet.</td></tr>';
    }

    var xlsHtml =
      '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">' +
      '<head><meta charset="utf-8" /></head><body>' +
      '<table style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11pt;">' +
        '<tr><td colspan="12" style="background:#B71C1C;color:#FFFFFF;font-size:16pt;font-weight:bold;padding:12px;text-align:center;">CHILLI BISTRO — GST &amp; ACCOUNTING LEDGER</td></tr>' +
        '<tr><td colspan="12" style="background:#FFF3E0;color:#5D4037;font-size:10pt;padding:6px;text-align:center;">GSTIN: ' + (store.gstin || '07AAAAA0000A1Z5') + ' | Address: ' + (store.cafeAddress || 'SCO 42, Sector 14') + ' | Generated: ' + new Date().toLocaleString() + '</td></tr>' +
        '<tr><td colspan="12" style="height:8px;"></td></tr>' +
        '<tr style="background:#E65100;color:#FFFFFF;font-weight:bold;">' +
          '<th style="border:1px solid #BF360C;padding:8px;">Voucher No.</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Order ID</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Date &amp; Time</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Table</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Customer Name</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Contact</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Items</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Net Subtotal</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">GST (' + gstRate + '%)</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Gross Total</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Payment Mode</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Status</th>' +
        '</tr>' +
        rowsHtml +
        '<tr style="background:#FDECEA;font-weight:bold;">' +
          '<td colspan="7" style="border:1px solid #D9C3B0;padding:8px;text-align:right;">TOTAL SUMMARY:</td>' +
          '<td style="border:1px solid #D9C3B0;padding:8px;text-align:right;">&#8377;' + totalNet + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:8px;text-align:right;">&#8377;' + totalGst + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:8px;text-align:right;color:#B71C1C;">&#8377;' + totalGross + '</td>' +
          '<td colspan="2" style="border:1px solid #D9C3B0;padding:8px;"></td>' +
        '</tr>' +
      '</table></body></html>';

    res.writeHead(200, {
      'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
      'Content-Disposition': 'attachment; filename="Chilli_Bistro_Accounting_Ledger.xls"'
    });
    return res.end(xlsHtml);
  }

  // Manager: Export Full Menu as Decorative Excel (.xls)
  if (pathname === '/api/manager/export/menu-xls' && method === 'GET') {
    var store = readStore();
    var mRows = '';
    (store.menu || []).forEach(function (it, idx) {
      var bg = idx % 2 === 0 ? '#FFFFFF' : '#FFF8F3';
      var dietColor = it.isVeg ? '#1E7E34' : '#C62828';
      mRows +=
        '<tr style="background:' + bg + ';">' +
          '<td style="border:1px solid #D9C3B0;padding:6px;">' + it.id + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;font-weight:bold;">' + it.name + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;">' + it.category + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;">' + (it.subCategory || '') + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;font-weight:bold;color:' + dietColor + ';">' + (it.isVeg ? 'VEG' : 'NON-VEG') + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;text-align:right;">&#8377;' + it.price + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;text-align:right;">' + (it.priceHalf ? '&#8377;' + it.priceHalf : '-') + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;text-align:center;">' + (it.offerPercent || 0) + '%</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;text-align:center;">' + (it.available ? 'IN STOCK' : 'OUT OF STOCK') + '</td>' +
          '<td style="border:1px solid #D9C3B0;padding:6px;">' + (it.description || '') + '</td>' +
        '</tr>';
    });

    var menuXls =
      '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">' +
      '<head><meta charset="utf-8" /></head><body>' +
      '<table style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11pt;">' +
        '<tr><td colspan="10" style="background:#B71C1C;color:#FFFFFF;font-size:16pt;font-weight:bold;padding:12px;text-align:center;">CHILLI BISTRO — MASTER MENU CATALOG</td></tr>' +
        '<tr><td colspan="10" style="background:#FFF3E0;color:#5D4037;font-size:10pt;padding:6px;text-align:center;">Total Dishes: ' + (store.menu || []).length + ' | Exported: ' + new Date().toLocaleString() + '</td></tr>' +
        '<tr style="background:#E65100;color:#FFFFFF;font-weight:bold;">' +
          '<th style="border:1px solid #BF360C;padding:8px;">ID</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Dish Name</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Category</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Sub-Category</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Diet</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Full Price</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Half Price</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Offer %</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Availability</th>' +
          '<th style="border:1px solid #BF360C;padding:8px;">Description</th>' +
        '</tr>' +
        mRows +
      '</table></body></html>';

    res.writeHead(200, {
      'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
      'Content-Disposition': 'attachment; filename="Chilli_Bistro_Menu.xls"'
    });
    return res.end(menuXls);
  }

  // Manager: Manage Tables
  if (pathname === '/api/manager/tables' && method === 'POST') {
    return readBody(req, function (err, body) {
      if (err) return sendJson(res, 400, { error: 'Invalid JSON' });
      var store = readStore();
      var tableNum = parseInt(body.tableNumber, 10);
      if (!tableNum || tableNum < 1) {
        return sendJson(res, 400, { error: 'Valid table number required' });
      }
      if (store.tables.indexOf(tableNum) === -1) {
        store.tables.push(tableNum);
        store.tables.sort(function (a, b) { return a - b; });
        writeStore(store);
        broadcastEvent('tables_updated', { tables: store.tables });
      }
      return sendJson(res, 200, { tables: store.tables });
    });
  }

  // GET Orders
  if (pathname === '/api/orders' && method === 'GET') {
    var store = readStore();
    return sendJson(res, 200, { orders: store.orders });
  }

  // Customer: Place Order (Counter Payment Mode)
  if (pathname === '/api/orders' && method === 'POST') {
    return readBody(req, function (err, body) {
      if (err) return sendJson(res, 400, { error: 'Invalid JSON' });
      var tableNum = String(body.tableNumber || '').trim();
      var customerName = String(body.customerName || '').trim();
      var contactNumber = String(body.contactNumber || '').trim();
      var paymentMode = "Counter"; // Strictly Counter Payment
      var items = Array.isArray(body.items) ? body.items : [];

      if (!tableNum || !customerName || !contactNumber || items.length === 0) {
        return sendJson(res, 400, {
          error: 'Table number, name, contact number, and at least one item are required'
        });
      }

      var store = readStore();
      var happyHourDiscount = (store.settings && store.settings.happyHourActive) ? (store.settings.happyHourDiscount || 0) : 0;
      var gstRate = (store.settings && store.settings.gstPercent) || 5;

      var normalizedItems = [];
      var subtotal = 0;

      for (var i = 0; i < items.length; i++) {
        var reqItem = items[i];
        var qty = Math.max(1, parseInt(reqItem.qty, 10) || 1);
        var menuMatch = null;
        for (var j = 0; j < store.menu.length; j++) {
          if (store.menu[j].id === reqItem.id) {
            menuMatch = store.menu[j];
            break;
          }
        }
        var unitOriginal = menuMatch ? (reqItem.portion === 'half' && menuMatch.priceHalf ? menuMatch.priceHalf : menuMatch.price) : (Number(reqItem.price) || 0);
        var offerPct = menuMatch ? menuMatch.offerPercent : 0;
        var unitFinal = computeDiscountedPrice(unitOriginal, offerPct, happyHourDiscount);
        subtotal += unitFinal * qty;

        normalizedItems.push({
          id: reqItem.id,
          name: menuMatch ? menuMatch.name : String(reqItem.name || 'Item'),
          portion: reqItem.portion || 'full',
          isVeg: menuMatch ? menuMatch.isVeg : true,
          qty: qty,
          unitPrice: unitFinal,
          originalPrice: unitOriginal,
          offerText: menuMatch ? menuMatch.offerText : '',
          note: String(reqItem.note || '').trim() // Dietary / allergy note
        });
      }

      var gstAmount = Math.round(subtotal * (gstRate / 100));
      var grandTotal = subtotal + gstAmount;

      var orderId = 'CB-' + String(Date.now()).slice(-6);
      var voucherNumber = 'INV-' + String(new Date().getFullYear()) + '-' + String(Date.now()).slice(-5);

      var order = {
        id: orderId,
        voucherNumber: voucherNumber,
        tableNumber: tableNum,
        customerName: customerName,
        contactNumber: contactNumber,
        paymentMode: paymentMode,
        items: normalizedItems,
        subtotal: subtotal,
        gstRate: gstRate,
        gstAmount: gstAmount,
        totalAmount: grandTotal,
        status: 'ordered', // ordered -> preparing -> ready -> received
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        receivedAt: null
      };

      store.orders.unshift(order);
      writeStore(store);

      broadcastEvent('new_order', { order: order });
      return sendJson(res, 201, { order: order });
    });
  }

  // Kitchen / Manager: Advance Order Status
  if (pathname.indexOf('/api/orders/') === 0 && pathname.indexOf('/status') > -1 && method === 'PATCH') {
    var orderId = pathname.replace('/api/orders/', '').replace('/status', '').trim();
    return readBody(req, function (err, body) {
      if (err) return sendJson(res, 400, { error: 'Invalid JSON' });
      var allowed = ['ordered', 'preparing', 'ready', 'received'];
      var nextStatus = String(body.status || '').trim();
      if (allowed.indexOf(nextStatus) === -1) {
        return sendJson(res, 400, { error: 'Invalid status' });
      }
      var store = readStore();
      var updatedOrder = null;
      for (var i = 0; i < store.orders.length; i++) {
        if (store.orders[i].id === orderId) {
          store.orders[i].status = nextStatus;
          store.orders[i].updatedAt = new Date().toISOString();
          if (nextStatus === 'received') {
            store.orders[i].receivedAt = new Date().toISOString();
          }
          updatedOrder = store.orders[i];
          break;
        }
      }
      if (!updatedOrder) {
        return sendJson(res, 404, { error: 'Order not found' });
      }
      writeStore(store);
      broadcastEvent('order_updated', { order: updatedOrder });
      return sendJson(res, 200, { order: updatedOrder });
    });
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

server.listen(PORT, function () {
  console.log('Chilli Bistro Cafe Automation Tool running at http://localhost:' + PORT);
  console.log('  Customer Station : http://localhost:' + PORT + '/customer?table=1');
  console.log('  Kitchen Station  : http://localhost:' + PORT + '/kitchen');
  console.log('  Manager Station  : http://localhost:' + PORT + '/manager');
});
