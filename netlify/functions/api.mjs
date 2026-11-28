import { getStore } from "@netlify/blobs";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function computeDiscountedPrice(price, offerPercent, happyHourDiscount) {
  const p = Number(price) || 0;
  let pct = (Number(offerPercent) || 0) + (Number(happyHourDiscount) || 0);
  if (pct <= 0) return p;
  if (pct > 90) pct = 90;
  return Math.round(p * (1 - pct / 100));
}

async function readStore() {
  const store = getStore("chilli-bistro-store");
  const existing = await store.get("state", { type: "json" });
  if (existing && Array.isArray(existing.menu) && Array.isArray(existing.tables) && Array.isArray(existing.orders)) {
    return existing;
  }
  
  // Default to the Chilli Bistro initialized store
  let initialMenu = [];
  try {
    const fs = await import("fs");
    const path = await import("path");
    const localStorePath = path.join(process.cwd(), "data", "store.json");
    if (fs.existsSync(localStorePath)) {
      const raw = fs.readFileSync(localStorePath, "utf-8");
      const parsed = JSON.parse(raw);
      if (parsed.menu && parsed.menu.length > 0) {
        await store.setJSON("state", parsed);
        return parsed;
      }
    }
  } catch (e) {}

  const fallback = {
    cafeName: "Chilli Bistro",
    tables: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15],
    menu: initialMenu,
    orders: [],
    settings: { gstPercent: 5, happyHourDiscount: 0, happyHourActive: false }
  };
  await store.setJSON("state", fallback);
  return fallback;
}

async function writeStore(state) {
  const store = getStore("chilli-bistro-store");
  await store.setJSON("state", state);
}

export default async (req) => {
  const url = new URL(req.url);
  const pathname = url.pathname;
  const method = req.method.toUpperCase();

  try {
    if (pathname === "/api/menu" && method === "GET") {
      const state = await readStore();
      return json({
        cafeName: state.cafeName || "Chilli Bistro",
        tables: state.tables,
        menu: state.menu,
        settings: state.settings || {}
      });
    }

    if (pathname === "/api/manager/login" && method === "POST") {
      const body = await req.json().catch(() => null);
      if (!body) return json({ error: "Invalid payload" }, 400);
      const state = await readStore();
      const expectedId = (state.settings && state.settings.managerLoginId) || "admin";
      const expectedPass = (state.settings && state.settings.managerPassword) || "chillibistro";
      const loginId = String(body.loginId || "").trim();
      const password = String(body.password || "");
      if (loginId === expectedId && password === expectedPass) {
        return json({ ok: true });
      }
      return json({ error: "Invalid Login ID or Password" }, 401);
    }

    if (pathname === "/api/manager/settings" && method === "POST") {
      const body = await req.json().catch(() => null);
      const state = await readStore();
      state.settings = state.settings || {};
      if (body.gstPercent !== undefined) state.settings.gstPercent = Number(body.gstPercent) || 0;
      if (body.happyHourDiscount !== undefined) state.settings.happyHourDiscount = Number(body.happyHourDiscount) || 0;
      if (body.happyHourActive !== undefined) state.settings.happyHourActive = Boolean(body.happyHourActive);
      await writeStore(state);
      return json({ settings: state.settings });
    }

    if (pathname.startsWith("/api/manager/items/") && pathname.endsWith("/toggle-availability") && method === "POST") {
      const itemId = decodeURIComponent(pathname.replace("/api/manager/items/", "").replace("/toggle-availability", "").trim());
      const state = await readStore();
      const found = state.menu.find((it) => it.id === itemId);
      if (!found) return json({ error: "Item not found" }, 404);
      found.available = !found.available;
      await writeStore(state);
      return json({ item: found, menu: state.menu });
    }

    if (pathname === "/api/manager/items" && method === "POST") {
      const body = await req.json().catch(() => null);
      if (!body || !body.name || body.price === undefined) {
        return json({ error: "Item name and price are required" }, 400);
      }
      const state = await readStore();
      const newItem = {
        id: "CB-" + String(Date.now()).slice(-5),
        name: String(body.name).trim(),
        category: String(body.category || "Special").trim(),
        subCategory: String(body.subCategory || "").trim(),
        isVeg: Boolean(body.isVeg),
        price: Number(body.price) || 0,
        priceHalf: body.priceHalf ? Number(body.priceHalf) : null,
        offerPercent: Number(body.offerPercent) || 0,
        offerText: String(body.offerText || "").trim(),
        description: String(body.description || "").trim(),
        tag: String(body.tag || "").trim(),
        available: body.available !== false
      };
      state.menu.push(newItem);
      await writeStore(state);
      return json({ item: newItem, menu: state.menu }, 201);
    }

    if (pathname.startsWith("/api/manager/items/") && !pathname.endsWith("/toggle-availability")) {
      const itemId = decodeURIComponent(pathname.replace("/api/manager/items/", "").trim());
      if (method === "PUT") {
        const body = await req.json().catch(() => null);
        const state = await readStore();
        const found = state.menu.find((it) => it.id === itemId);
        if (!found) return json({ error: "Item not found" }, 404);
        if (body.name !== undefined) found.name = String(body.name).trim();
        if (body.price !== undefined) found.price = Number(body.price) || 0;
        if (body.priceHalf !== undefined) found.priceHalf = body.priceHalf ? Number(body.priceHalf) : null;
        if (body.offerPercent !== undefined) found.offerPercent = Number(body.offerPercent) || 0;
        if (body.tag !== undefined) found.tag = String(body.tag).trim();
        await writeStore(state);
        return json({ item: found, menu: state.menu });
      }
      if (method === "DELETE") {
        const state = await readStore();
        state.menu = state.menu.filter((it) => it.id !== itemId);
        await writeStore(state);
        return json({ ok: true, menu: state.menu });
      }
    }

    if (pathname === "/api/manager/menu/import-csv" && method === "POST") {
      const body = await req.json().catch(() => null);
      const csvText = (body && (body.csvText || body.raw)) || "";
      if (!csvText) return json({ error: "CSV content is empty" }, 400);
      const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) return json({ error: "CSV has no data rows" }, 400);
      const state = await readStore();
      state.lastMenuBackup = JSON.parse(JSON.stringify(state.menu || []));
      const existingNames = {};
      (state.menu || []).forEach((it) => { existingNames[String(it.name || "").toLowerCase().trim()] = true; });
      let importedCount = 0;
      for (let i = 1; i < lines.length; i++) {
        const row = lines[i].split(",");
        if (row.length >= 4) {
          const name = row[0].trim();
          if (!name || existingNames[name.toLowerCase()]) continue;
          existingNames[name.toLowerCase()] = true;
          const isVeg = (row[3] || "").toUpperCase().indexOf("VEG") > -1 && (row[3] || "").toUpperCase().indexOf("NON") === -1;
          const offerPercent = row[6] ? (Number(row[6]) || 0) : 0;
          state.menu.push({
            id: "CB-" + String(Date.now() + i).slice(-5),
            name,
            category: row[1].trim() || "Specials",
            subCategory: (row[2] || "").trim(),
            isVeg,
            price: Number(row[4]) || 100,
            priceHalf: row[5] ? (Number(row[5]) || null) : null,
            offerPercent,
            offerText: offerPercent > 0 ? `${offerPercent}% Off` : "",
            description: (row[7] || "").trim(),
            tag: "",
            available: true
          });
          importedCount++;
        }
      }
      await writeStore(state);
      return json({ ok: true, importedCount, totalItems: state.menu.length });
    }

    if (pathname === "/api/manager/menu/undo-csv" && method === "POST") {
      const state = await readStore();
      if (!Array.isArray(state.lastMenuBackup) || state.lastMenuBackup.length === 0) {
        return json({ error: "No recent CSV import backup available to undo." }, 400);
      }
      state.menu = JSON.parse(JSON.stringify(state.lastMenuBackup));
      state.lastMenuBackup = null;
      await writeStore(state);
      return json({ ok: true, totalItems: state.menu.length });
    }

    if (pathname === "/api/manager/menu/reset-original" && method === "POST") {
      const state = await readStore();
      state.lastMenuBackup = JSON.parse(JSON.stringify(state.menu || []));
      state.menu = JSON.parse(JSON.stringify(initialState.menu || []));
      await writeStore(state);
      return json({ ok: true, totalItems: state.menu.length });
    }

    if ((pathname === "/api/manager/export/accounting-xls" || pathname === "/api/manager/export/accounting-csv") && method === "GET") {
      const state = await readStore();
      const gstRate = (state.settings && state.settings.gstPercent) || 5;
      let totalGross = 0, totalGst = 0, totalNet = 0;
      let rowsHtml = "";
      (state.orders || []).forEach((o, idx) => {
        const sub = Number(o.subtotal) || Number(o.totalAmount) || 0;
        const gst = Number(o.gstAmount) || Math.round(sub * (gstRate / 100));
        const grand = Number(o.totalAmount) || (sub + gst);
        const count = (o.items || []).reduce((sum, it) => sum + it.qty, 0);
        totalNet += sub; totalGst += gst; totalGross += grand;
        const bg = idx % 2 === 0 ? "#FFFFFF" : "#FFF8F3";
        rowsHtml += `<tr style="background:${bg};"><td style="border:1px solid #D9C3B0;padding:6px;">${o.voucherNumber || o.id}</td><td style="border:1px solid #D9C3B0;padding:6px;">${o.id}</td><td style="border:1px solid #D9C3B0;padding:6px;">${new Date(o.createdAt).toLocaleString()}</td><td style="border:1px solid #D9C3B0;padding:6px;text-align:center;">Table ${o.tableNumber}</td><td style="border:1px solid #D9C3B0;padding:6px;">${o.customerName || "Walk-in"}</td><td style="border:1px solid #D9C3B0;padding:6px;">${o.contactNumber || ""}</td><td style="border:1px solid #D9C3B0;padding:6px;text-align:center;">${count}</td><td style="border:1px solid #D9C3B0;padding:6px;text-align:right;">&#8377;${sub}</td><td style="border:1px solid #D9C3B0;padding:6px;text-align:right;">&#8377;${gst}</td><td style="border:1px solid #D9C3B0;padding:6px;text-align:right;font-weight:bold;">&#8377;${grand}</td><td style="border:1px solid #D9C3B0;padding:6px;text-align:center;">${o.paymentMode || "Counter"}</td><td style="border:1px solid #D9C3B0;padding:6px;text-align:center;font-weight:bold;color:#1E7E34;">${o.status.toUpperCase()}</td></tr>`;
      });
      if (!rowsHtml) rowsHtml = `<tr><td colspan="12" style="border:1px solid #D9C3B0;padding:12px;text-align:center;color:#666;">No orders recorded yet.</td></tr>`;
      const xlsHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8" /></head><body><table style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11pt;"><tr><td colspan="12" style="background:#B71C1C;color:#FFFFFF;font-size:16pt;font-weight:bold;padding:12px;text-align:center;">CHILLI BISTRO — GST &amp; ACCOUNTING LEDGER</td></tr><tr><td colspan="12" style="background:#FFF3E0;color:#5D4037;font-size:10pt;padding:6px;text-align:center;">GSTIN: ${state.gstin || "07AAAAA0000A1Z5"} | Generated: ${new Date().toLocaleString()}</td></tr><tr style="background:#E65100;color:#FFFFFF;font-weight:bold;"><th style="border:1px solid #BF360C;padding:8px;">Voucher No.</th><th style="border:1px solid #BF360C;padding:8px;">Order ID</th><th style="border:1px solid #BF360C;padding:8px;">Date &amp; Time</th><th style="border:1px solid #BF360C;padding:8px;">Table</th><th style="border:1px solid #BF360C;padding:8px;">Customer Name</th><th style="border:1px solid #BF360C;padding:8px;">Contact</th><th style="border:1px solid #BF360C;padding:8px;">Items</th><th style="border:1px solid #BF360C;padding:8px;">Net Subtotal</th><th style="border:1px solid #BF360C;padding:8px;">GST (${gstRate}%)</th><th style="border:1px solid #BF360C;padding:8px;">Gross Total</th><th style="border:1px solid #BF360C;padding:8px;">Payment Mode</th><th style="border:1px solid #BF360C;padding:8px;">Status</th></tr>${rowsHtml}<tr style="background:#FDECEA;font-weight:bold;"><td colspan="7" style="border:1px solid #D9C3B0;padding:8px;text-align:right;">TOTAL SUMMARY:</td><td style="border:1px solid #D9C3B0;padding:8px;text-align:right;">&#8377;${totalNet}</td><td style="border:1px solid #D9C3B0;padding:8px;text-align:right;">&#8377;${totalGst}</td><td style="border:1px solid #D9C3B0;padding:8px;text-align:right;color:#B71C1C;">&#8377;${totalGross}</td><td colspan="2" style="border:1px solid #D9C3B0;padding:8px;"></td></tr></table></body></html>`;
      return new Response(xlsHtml, {
        headers: {
          "Content-Type": "application/vnd.ms-excel; charset=utf-8",
          "Content-Disposition": 'attachment; filename="Chilli_Bistro_Accounting_Ledger.xls"'
        }
      });
    }

    if (pathname === "/api/manager/export/menu-xls" && method === "GET") {
      const state = await readStore();
      let mRows = "";
      (state.menu || []).forEach((it, idx) => {
        const bg = idx % 2 === 0 ? "#FFFFFF" : "#FFF8F3";
        const dietColor = it.isVeg ? "#1E7E34" : "#C62828";
        mRows += `<tr style="background:${bg};"><td style="border:1px solid #D9C3B0;padding:6px;">${it.id}</td><td style="border:1px solid #D9C3B0;padding:6px;font-weight:bold;">${it.name}</td><td style="border:1px solid #D9C3B0;padding:6px;">${it.category}</td><td style="border:1px solid #D9C3B0;padding:6px;">${it.subCategory || ""}</td><td style="border:1px solid #D9C3B0;padding:6px;font-weight:bold;color:${dietColor};">${it.isVeg ? "VEG" : "NON-VEG"}</td><td style="border:1px solid #D9C3B0;padding:6px;text-align:right;">&#8377;${it.price}</td><td style="border:1px solid #D9C3B0;padding:6px;text-align:right;">${it.priceHalf ? "&#8377;" + it.priceHalf : "-"}</td><td style="border:1px solid #D9C3B0;padding:6px;text-align:center;">${it.offerPercent || 0}%</td><td style="border:1px solid #D9C3B0;padding:6px;text-align:center;">${it.available ? "IN STOCK" : "OUT OF STOCK"}</td><td style="border:1px solid #D9C3B0;padding:6px;">${it.description || ""}</td></tr>`;
      });
      const menuXls = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8" /></head><body><table style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11pt;"><tr><td colspan="10" style="background:#B71C1C;color:#FFFFFF;font-size:16pt;font-weight:bold;padding:12px;text-align:center;">CHILLI BISTRO — MASTER MENU CATALOG</td></tr><tr style="background:#E65100;color:#FFFFFF;font-weight:bold;"><th style="border:1px solid #BF360C;padding:8px;">ID</th><th style="border:1px solid #BF360C;padding:8px;">Dish Name</th><th style="border:1px solid #BF360C;padding:8px;">Category</th><th style="border:1px solid #BF360C;padding:8px;">Sub-Category</th><th style="border:1px solid #BF360C;padding:8px;">Diet</th><th style="border:1px solid #BF360C;padding:8px;">Full Price</th><th style="border:1px solid #BF360C;padding:8px;">Half Price</th><th style="border:1px solid #BF360C;padding:8px;">Offer %</th><th style="border:1px solid #BF360C;padding:8px;">Availability</th><th style="border:1px solid #BF360C;padding:8px;">Description</th></tr>${mRows}</table></body></html>`;
      return new Response(menuXls, {
        headers: {
          "Content-Type": "application/vnd.ms-excel; charset=utf-8",
          "Content-Disposition": 'attachment; filename="Chilli_Bistro_Menu.xls"'
        }
      });
    }

    if (pathname === "/api/orders" && method === "GET") {
      const state = await readStore();
      return json({ orders: state.orders });
    }

    if (pathname === "/api/orders" && method === "POST") {
      const body = await req.json().catch(() => null);
      if (!body) return json({ error: "Invalid JSON" }, 400);

      const tableNumber = String(body.tableNumber || "").trim();
      const customerName = String(body.customerName || "").trim();
      const contactNumber = String(body.contactNumber || "").trim();
      const items = Array.isArray(body.items) ? body.items : [];

      if (!tableNumber || !customerName || !contactNumber || items.length === 0) {
        return json({ error: "Table number, name, contact number, and items are required" }, 400);
      }

      const state = await readStore();
      const happyHourDiscount = (state.settings && state.settings.happyHourActive) ? (state.settings.happyHourDiscount || 0) : 0;
      const gstRate = (state.settings && state.settings.gstPercent) || 5;

      let subtotal = 0;
      const normalizedItems = items.map((reqItem) => {
        const qty = Math.max(1, parseInt(reqItem.qty, 10) || 1);
        const menuMatch = state.menu.find((m) => m.id === reqItem.id);
        const unitOriginal = menuMatch ? (reqItem.portion === 'half' && menuMatch.priceHalf ? menuMatch.priceHalf : menuMatch.price) : (Number(reqItem.price) || 0);
        const offerPct = menuMatch ? menuMatch.offerPercent : 0;
        const unitFinal = computeDiscountedPrice(unitOriginal, offerPct, happyHourDiscount);
        subtotal += unitFinal * qty;

        return {
          id: reqItem.id,
          name: menuMatch ? menuMatch.name : String(reqItem.name || "Item"),
          portion: reqItem.portion || "full",
          isVeg: menuMatch ? menuMatch.isVeg : true,
          qty,
          unitPrice: unitFinal,
          originalPrice: unitOriginal,
          offerText: menuMatch ? menuMatch.offerText : "",
          note: String(reqItem.note || "").trim()
        };
      });

      const gstAmount = Math.round(subtotal * (gstRate / 100));
      const grandTotal = subtotal + gstAmount;

      const order = {
        id: "CB-" + String(Date.now()).slice(-6),
        voucherNumber: "INV-" + new Date().getFullYear() + "-" + String(Date.now()).slice(-5),
        tableNumber,
        customerName,
        contactNumber,
        paymentMode: "Counter",
        items: normalizedItems,
        subtotal,
        gstRate,
        gstAmount,
        totalAmount: grandTotal,
        status: "ordered",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        receivedAt: null
      };

      state.orders.unshift(order);
      await writeStore(state);
      return json({ order }, 201);
    }

    if (pathname.startsWith("/api/orders/") && pathname.endsWith("/status") && method === "PATCH") {
      const orderId = decodeURIComponent(pathname.replace("/api/orders/", "").replace("/status", "").trim());
      const body = await req.json().catch(() => null);
      const state = await readStore();
      const found = state.orders.find((o) => o.id === orderId);
      if (!found) return json({ error: "Order not found" }, 404);

      found.status = String(body.status || "").trim();
      found.updatedAt = new Date().toISOString();
      if (found.status === "received") {
        found.receivedAt = new Date().toISOString();
      }
      await writeStore(state);
      return json({ order: found });
    }

    return json({ error: "Not Found" }, 404);
  } catch (err) {
    return json({ error: err && err.message ? err.message : "Server error" }, 500);
  }
};

export const config = {
  path: ["/api/*"]
};
