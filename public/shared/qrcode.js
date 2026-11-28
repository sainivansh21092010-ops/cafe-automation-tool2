/* Lightweight Zero-Dependency QR Code Generator (Model 2, Byte Mode, EC Level M) */
(function (global) {
  'use strict';

  // GF(256) log/exp tables for Reed-Solomon (primitive polynomial 0x11d)
  var EXP = new Array(512);
  var LOG = new Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 256) x ^= 285;
    }
    for (var j = 255; j < 512; j++) {
      EXP[j] = EXP[j - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    var poly = [1];
    for (var i = 0; i < degree; i++) {
      var next = new Array(poly.length + 1);
      for (var k = 0; k < next.length; k++) next[k] = 0;
      var root = EXP[i];
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], root);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecCount) {
    var gen = rsGeneratorPoly(ecCount);
    var res = data.slice();
    for (var i = 0; i < ecCount; i++) res.push(0);
    for (var j = 0; j < data.length; j++) {
      var factor = res[j];
      if (factor !== 0) {
        for (var k = 0; k < gen.length; k++) {
          res[j + k] ^= gfMul(gen[k], factor);
        }
      }
    }
    return res.slice(data.length);
  }

  // Version specs for EC Level M (versions 1..8)
  // [totalDataBytes, ecBytesPerBlock, numBlocksGroup1, dataBytesGroup1, numBlocksGroup2, dataBytesGroup2, alignCenters]
  var SPECS = {
    1: [16, 10, 1, 16, 0, 0, []],
    2: [28, 16, 1, 28, 0, 0, [6, 18]],
    3: [44, 26, 1, 44, 0, 0, [6, 22]],
    4: [64, 18, 2, 32, 0, 0, [6, 26]],
    5: [86, 24, 2, 43, 0, 0, [6, 30]],
    6: [108, 16, 4, 27, 0, 0, [6, 34]],
    7: [124, 18, 4, 31, 0, 0, [6, 22, 38]],
    8: [154, 22, 2, 38, 2, 39, [6, 24, 42]]
  };

  function utf8Bytes(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 128) out.push(c);
      else if (c < 2048) {
        out.push(192 | (c >> 6));
        out.push(128 | (c & 63));
      } else {
        out.push(224 | (c >> 12));
        out.push(128 | ((c >> 6) & 63));
        out.push(128 | (c & 63));
      }
    }
    return out;
  }

  function chooseVersion(byteLen) {
    for (var v = 1; v <= 8; v++) {
      // 4 bits mode + 8 bits length + payload + 4 bits terminator -> overhead ~2 bytes
      if (byteLen + 2 <= SPECS[v][0]) return v;
    }
    return 8;
  }

  function buildDataCodewords(bytes, version) {
    var cap = SPECS[version][0];
    var bits = [];
    function pushBits(val, len) {
      for (var i = len - 1; i >= 0; i--) {
        bits.push((val >> i) & 1);
      }
    }
    // Byte mode = 0100
    pushBits(4, 4);
    pushBits(bytes.length, 8);
    for (var i = 0; i < bytes.length; i++) {
      pushBits(bytes[i], 8);
    }
    var maxBits = cap * 8;
    var term = Math.min(4, maxBits - bits.length);
    pushBits(0, term);
    while (bits.length % 8 !== 0) bits.push(0);

    var codewords = [];
    for (var j = 0; j < bits.length; j += 8) {
      var b = 0;
      for (var k = 0; k < 8; k++) b = (b << 1) | bits[j + k];
      codewords.push(b);
    }
    var padIdx = 0;
    var pads = [236, 17];
    while (codewords.length < cap) {
      codewords.push(pads[padIdx % 2]);
      padIdx++;
    }
    return codewords;
  }

  function interleaveBlocks(codewords, version) {
    var spec = SPECS[version];
    var ecPerBlock = spec[1];
    var g1Count = spec[2], g1Len = spec[3];
    var g2Count = spec[4], g2Len = spec[5];

    var dataBlocks = [];
    var ecBlocks = [];
    var offset = 0;

    for (var i = 0; i < g1Count; i++) {
      var blk1 = codewords.slice(offset, offset + g1Len);
      offset += g1Len;
      dataBlocks.push(blk1);
      ecBlocks.push(rsEncode(blk1, ecPerBlock));
    }
    for (var j = 0; j < g2Count; j++) {
      var blk2 = codewords.slice(offset, offset + g2Len);
      offset += g2Len;
      dataBlocks.push(blk2);
      ecBlocks.push(rsEncode(blk2, ecPerBlock));
    }

    var result = [];
    var maxDataLen = Math.max(g1Len, g2Len);
    for (var c = 0; c < maxDataLen; c++) {
      for (var b = 0; b < dataBlocks.length; b++) {
        if (c < dataBlocks[b].length) result.push(dataBlocks[b][c]);
      }
    }
    for (var e = 0; e < ecPerBlock; e++) {
      for (var b2 = 0; b2 < ecBlocks.length; b2++) {
        result.push(ecBlocks[b2][e]);
      }
    }
    return result;
  }

  function makeMatrix(version) {
    var size = version * 4 + 17;
    var grid = new Array(size);
    var reserved = new Array(size);
    for (var r = 0; r < size; r++) {
      grid[r] = new Array(size);
      reserved[r] = new Array(size);
      for (var c = 0; c < size; c++) {
        grid[r][c] = 0;
        reserved[r][c] = false;
      }
    }

    function setMod(r, c, val, lock) {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      grid[r][c] = val ? 1 : 0;
      if (lock) reserved[r][c] = true;
    }

    function drawFinder(top, left) {
      for (var r = -1; r <= 7; r++) {
        for (var c = -1; c <= 7; c++) {
          var isBorder = r === -1 || r === 7 || c === -1 || c === 7;
          var isOuter = r === 0 || r === 6 || c === 0 || c === 6;
          var isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          var val = !isBorder && (isOuter || isInner);
          setMod(top + r, left + c, val, true);
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (var i = 8; i < size - 8; i++) {
      var bit = i % 2 === 0;
      setMod(6, i, bit, true);
      setMod(i, 6, bit, true);
    }

    // Alignment patterns
    var centers = SPECS[version][6];
    for (var a = 0; a < centers.length; a++) {
      for (var b = 0; b < centers.length; b++) {
        var cr = centers[a], cc = centers[b];
        if (reserved[cr][cc]) continue;
        for (var dr = -2; dr <= 2; dr++) {
          for (var dc = -2; dc <= 2; dc++) {
            var on = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setMod(cr + dr, cc + dc, on, true);
          }
        }
      }
    }

    // Reserve format info areas
    for (var k = 0; k < 9; k++) {
      if (k !== 6) {
        reserved[8][k] = true;
        reserved[k][8] = true;
      }
    }
    for (var m = 0; m < 8; m++) {
      reserved[8][size - 1 - m] = true;
      reserved[size - 1 - m][8] = true;
    }
    // Dark module
    setMod(size - 8, 8, true, true);

    // Reserve version info for version >= 7
    if (version >= 7) {
      for (var vr = 0; vr < 6; vr++) {
        for (var vc = 0; vc < 3; vc++) {
          reserved[vr][size - 11 + vc] = true;
          reserved[size - 11 + vc][vr] = true;
        }
      }
    }

    return { size: size, grid: grid, reserved: reserved };
  }

  function placeData(mat, finalBytes) {
    var size = mat.size;
    var bitIdx = 0;
    var totalBits = finalBytes.length * 8;
    var dir = -1;
    for (var col = size - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (var step = 0; step < size; step++) {
        var r = dir === -1 ? size - 1 - step : step;
        for (var dx = 0; dx < 2; dx++) {
          var c = col - dx;
          if (!mat.reserved[r][c]) {
            var bit = 0;
            if (bitIdx < totalBits) {
              var b = finalBytes[bitIdx >> 3];
              bit = (b >> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            mat.grid[r][c] = bit;
          }
        }
      }
      dir = -dir;
    }
  }

  function applyMaskAndFormat(mat, maskId) {
    var size = mat.size;
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        if (mat.reserved[r][c]) continue;
        var invert = false;
        if (maskId === 0) invert = (r + c) % 2 === 0;
        else if (maskId === 1) invert = r % 2 === 0;
        else if (maskId === 2) invert = c % 3 === 0;
        else if (maskId === 3) invert = (r + c) % 3 === 0;
        if (invert) mat.grid[r][c] ^= 1;
      }
    }

    // Format info for EC Level M (00) + maskId (3 bits), BCH(15,5) masked with 0x5412
    var data = (0 << 3) | maskId;
    var rem = data << 10;
    var poly = 0x537;
    for (var i = 4; i >= 0; i--) {
      if ((rem >> (i + 10)) & 1) rem ^= poly << i;
    }
    var fmt = ((data << 10) | rem) ^ 0x5412;

    for (var k = 0; k <= 5; k++) {
      var bitHi = (fmt >> (14 - k)) & 1;
      mat.grid[8][k] = bitHi;
      mat.grid[size - 1 - k][8] = bitHi;
    }
    mat.grid[8][7] = (fmt >> 8) & 1;
    mat.grid[size - 7][8] = (fmt >> 8) & 1;
    mat.grid[8][8] = (fmt >> 7) & 1;
    mat.grid[8][size - 8] = (fmt >> 7) & 1;
    mat.grid[7][8] = (fmt >> 6) & 1;
    mat.grid[8][size - 7] = (fmt >> 6) & 1;
    for (var m = 0; m <= 5; m++) {
      var bitLo = (fmt >> (5 - m)) & 1;
      mat.grid[5 - m][8] = bitLo;
      mat.grid[8][size - 6 + m] = bitLo;
    }
  }

  function renderQRToCanvas(canvas, text, pxSize) {
    var bytes = utf8Bytes(text);
    var version = chooseVersion(bytes.length);
    var codewords = buildDataCodewords(bytes, version);
    var interleaved = interleaveBlocks(codewords, version);
    var mat = makeMatrix(version);
    placeData(mat, interleaved);
    applyMaskAndFormat(mat, 0);

    var quiet = 4;
    var totalMods = mat.size + quiet * 2;
    var scale = Math.max(2, Math.floor((pxSize || 200) / totalMods));
    var dim = totalMods * scale;
    canvas.width = dim;
    canvas.height = dim;

    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, dim, dim);
    ctx.fillStyle = '#111216';

    for (var r = 0; r < mat.size; r++) {
      for (var c = 0; c < mat.size; c++) {
        if (mat.grid[r][c]) {
          ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
        }
      }
    }
  }

  global.CafeQR = {
    renderToCanvas: renderQRToCanvas
  };
})(window);
