(function () {
  'use strict';

  var VEG_BACKGROUNDS = {
    'default': '/images/bg-maincourse-veg.jpg',
    'Main Course': '/images/bg-maincourse-veg.jpg',
    'Continental': '/images/bg-continental-veg.jpg',
    'Tandoor Se': '/images/bg-tandoor-veg.jpg',
    'Chinese': '/images/bg-kitchen.jpg',
    'Beverages': '/images/bg-espresso.jpg',
    'Snacks & Combos': '/images/bg-continental-veg.jpg',
    'Salads & Chaats': '/images/bg-salads-chaats.jpg',
    'Raitas': '/images/bg-salads-chaats.jpg',
    'Desserts': '/images/bg-desserts.jpg',
    'Drinks & Desserts': '/images/bg-desserts.jpg',
    'Combos': '/images/bg-thalis-biryani.jpg',
    'Rice & Biryani': '/images/bg-thalis-biryani.jpg',
    'Thalis': '/images/bg-thalis-biryani.jpg'
  };

  var NONVEG_BACKGROUNDS = {
    'default': '/images/bg-maincourse-nonveg.jpg',
    'Main Course': '/images/bg-maincourse-nonveg.jpg',
    'Continental': '/images/bg-continental-nonveg.jpg',
    'Tandoor Se': '/images/bg-tandoor-nonveg.jpg',
    'Chinese': '/images/bg-tandoor-nonveg.jpg',
    'Beverages': '/images/bg-espresso.jpg',
    'Snacks & Combos': '/images/bg-continental-nonveg.jpg',
    'Salads & Chaats': '/images/bg-salads-chaats.jpg',
    'Raitas': '/images/bg-salads-chaats.jpg',
    'Desserts': '/images/bg-desserts.jpg',
    'Drinks & Desserts': '/images/bg-desserts.jpg',
    'Combos': '/images/bg-thalis-biryani.jpg',
    'Rice & Biryani': '/images/bg-thalis-biryani.jpg',
    'Thalis': '/images/bg-thalis-biryani.jpg'
  };

  var BG_IMAGES = [
    '/images/bg-maincourse-veg.jpg',
    '/images/bg-maincourse-nonveg.jpg',
    '/images/bg-continental-veg.jpg',
    '/images/bg-continental-nonveg.jpg',
    '/images/bg-tandoor-veg.jpg',
    '/images/bg-tandoor-nonveg.jpg',
    '/images/bg-salads-chaats.jpg',
    '/images/bg-thalis-biryani.jpg',
    '/images/bg-desserts.jpg',
    '/images/bg-kitchen.jpg',
    '/images/bg-espresso.jpg'
  ];

  var bgLayers = [];
  var activeCategory = 'default';
  var activeDietMode = 'VEG';

  function initBackgroundStage() {
    var stage = document.getElementById('bg-stage');
    if (!stage) {
      stage = document.createElement('div');
      stage.id = 'bg-stage';
      document.body.insertBefore(stage, document.body.firstChild);
    }

    var vignette = document.getElementById('bg-vignette');
    if (!vignette) {
      vignette = document.createElement('div');
      vignette.id = 'bg-vignette';
      document.body.insertBefore(vignette, document.body.firstChild);
    }

    stage.innerHTML = '';
    bgLayers = [];

    for (var i = 0; i < BG_IMAGES.length; i++) {
      var layer = document.createElement('div');
      layer.className = 'bg-layer' + (i === 0 ? ' active' : '');
      layer.style.backgroundImage = 'url("' + BG_IMAGES[i] + '")';
      layer.setAttribute('data-bg-src', BG_IMAGES[i]);
      stage.appendChild(layer);
      bgLayers.push(layer);
    }

    window.addEventListener('scroll', updateBackgroundOnScroll, { passive: true });
    setCategoryBackground('default');
  }

  function setDietMode(mode) {
    activeDietMode = mode === 'NON-VEG' ? 'NON-VEG' : 'VEG';
    setCategoryBackground(activeCategory, true);
  }

  function setCategoryBackground(cat, force) {
    if (!cat) cat = 'default';
    if (!force && cat === activeCategory) return;
    activeCategory = cat;
    var map = activeDietMode === 'NON-VEG' ? NONVEG_BACKGROUNDS : VEG_BACKGROUNDS;
    var targetImg = map[cat] || map['default'];

    for (var i = 0; i < bgLayers.length; i++) {
      var src = bgLayers[i].getAttribute('data-bg-src');
      if (src === targetImg) {
        bgLayers[i].style.opacity = '1';
        bgLayers[i].classList.add('active');
      } else {
        bgLayers[i].style.opacity = '0';
        bgLayers[i].classList.remove('active');
      }
    }
  }

  function updateBackgroundOnScroll() {
    var categoryHeaders = document.querySelectorAll('[data-category-trigger]');
    if (categoryHeaders.length > 0) {
      var bestCat = null;
      var minDistance = 99999;
      categoryHeaders.forEach(function (el) {
        var rect = el.getBoundingClientRect();
        var dist = Math.abs(rect.top - 120);
        if (rect.top <= window.innerHeight * 0.75 && dist < minDistance) {
          minDistance = dist;
          bestCat = el.getAttribute('data-category-trigger');
        }
      });
      if (bestCat) {
        setCategoryBackground(bestCat);
        return;
      }
    }
  }

  function initCursorAnimation() {
    if (!window.matchMedia || !window.matchMedia('(pointer: fine)').matches) {
      return;
    }

    document.body.classList.add('custom-cursor-active');

    var dot = document.createElement('div');
    dot.id = 'cursor-dot';
    var ring = document.createElement('div');
    ring.id = 'cursor-ring';
    var glow = document.createElement('div');
    glow.id = 'cursor-glow';

    document.body.appendChild(glow);
    document.body.appendChild(ring);
    document.body.appendChild(dot);

    var mouseX = -100;
    var mouseY = -100;
    var ringX = -100;
    var ringY = -100;
    var glowX = -100;
    var glowY = -100;

    window.addEventListener('mousemove', function (e) {
      mouseX = e.clientX;
      mouseY = e.clientY;
      dot.style.transform = 'translate3d(' + mouseX + 'px, ' + mouseY + 'px, 0)';

      var target = e.target;
      var interactive = target && target.closest && target.closest('button, a, input, select, textarea, .floating-panel, [data-interactive], .gate-card');
      if (interactive) {
        ring.classList.add('hovering');
      } else {
        ring.classList.remove('hovering');
      }
    }, { passive: true });

    window.addEventListener('mousedown', function () {
      ring.classList.add('clicking');
    });

    window.addEventListener('mouseup', function () {
      ring.classList.remove('clicking');
    });

    function animate() {
      ringX += (mouseX - ringX) * 0.18;
      ringY += (mouseY - ringY) * 0.18;
      glowX += (mouseX - glowX) * 0.1;
      glowY += (mouseY - glowY) * 0.1;

      ring.style.transform = 'translate3d(' + ringX.toFixed(1) + 'px, ' + ringY.toFixed(1) + 'px, 0)';
      glow.style.transform = 'translate3d(' + glowX.toFixed(1) + 'px, ' + glowY.toFixed(1) + 'px, 0)';

      requestAnimationFrame(animate);
    }
    requestAnimationFrame(animate);
  }

  var revealObserver = null;
  function observeReveals(root) {
    var scope = root || document;
    var nodes = scope.querySelectorAll('[data-reveal]');
    if (!('IntersectionObserver' in window)) {
      for (var i = 0; i < nodes.length; i++) {
        nodes[i].classList.add('revealed');
      }
      return;
    }

    if (!revealObserver) {
      revealObserver = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting) {
            var el = entries[i].target;
            var delay = el.getAttribute('data-delay') || '0';
            el.style.transitionDelay = delay + 'ms';
            el.classList.add('revealed');
            revealObserver.unobserve(el);
          }
        }
      }, { threshold: 0.05 });
    }

    for (var j = 0; j < nodes.length; j++) {
      if (!nodes[j].classList.contains('revealed')) {
        revealObserver.observe(nodes[j]);
      }
    }
  }

  function showToast(message) {
    var toast = document.getElementById('global-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'global-toast';
      toast.className = 'toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () {
      toast.classList.remove('show');
    }, 3200);
  }

  // Natural Human Female AI Voice selector (prefers Neural / Online / Natural female voices)
  var cachedFemaleVoice = null;
  var FEMALE_VOICE_PRIORITY = [
    /microsoft neerja online/i,
    /microsoft swara online/i,
    /microsoft aria online/i,
    /microsoft jenny online/i,
    /microsoft neerja/i,
    /microsoft aria/i,
    /microsoft jenny/i,
    /google uk english female/i,
    /google.*hindi/i,
    /samantha/i,
    /veena/i,
    /lekha/i,
    /karen/i,
    /tessa/i,
    /victoria/i,
    /microsoft zira/i,
    /hazel/i
  ];
  var MALE_VOICE_EXCLUDE = /\b(male|david|mark|george|ravi|hemant|prabhat|madhur|daniel|alex|fred|richard|james|guy|ryan)\b/i;

  function selectHumanFemaleVoice() {
    if (!('speechSynthesis' in window)) return null;
    var voices = window.speechSynthesis.getVoices() || [];
    if (voices.length === 0) return cachedFemaleVoice;

    for (var p = 0; p < FEMALE_VOICE_PRIORITY.length; p++) {
      var match = voices.find(function (v) { return FEMALE_VOICE_PRIORITY[p].test(v.name || ''); });
      if (match) {
        cachedFemaleVoice = match;
        return match;
      }
    }

    // Fallback: any Natural/Online English or Indian voice that isn't male
    var natural = voices.find(function (v) {
      var name = v.name || '';
      var lang = v.lang || '';
      return /natural|online|neural|female|woman/i.test(name) && !MALE_VOICE_EXCLUDE.test(name) && (/^en/i.test(lang) || /^hi/i.test(lang));
    });
    if (natural) {
      cachedFemaleVoice = natural;
      return natural;
    }

    var enNonMale = voices.find(function (v) {
      return /^en/i.test(v.lang || '') && !MALE_VOICE_EXCLUDE.test(v.name || '');
    });
    cachedFemaleVoice = enNonMale || voices[0] || null;
    return cachedFemaleVoice;
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.getVoices();
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', selectHumanFemaleVoice);
      } else {
        window.speechSynthesis.onvoiceschanged = selectHumanFemaleVoice;
      }
    } catch (e) {}
  }

  function speakHumanFemale(phrase, opts) {
    opts = opts || {};
    if (!('speechSynthesis' in window)) {
      if (opts.onerror) opts.onerror();
      return;
    }
    try {
      if (opts.cancel !== false) window.speechSynthesis.cancel();
      var utter = new SpeechSynthesisUtterance(phrase);
      var voice = selectHumanFemaleVoice();
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang || 'en-IN';
      } else {
        utter.lang = 'en-IN';
      }
      utter.rate = opts.rate || 0.94;
      utter.pitch = opts.pitch || 1.06;
      utter.volume = 1;
      if (opts.onend) utter.onend = opts.onend;
      if (opts.onerror) utter.onerror = opts.onerror;
      window.speechSynthesis.speak(utter);
    } catch (e) {
      if (opts.onerror) opts.onerror();
    }
  }

  window.CafeEffects = {
    initBackgroundStage: initBackgroundStage,
    setDietMode: setDietMode,
    setCategoryBackground: setCategoryBackground,
    updateBackgroundOnScroll: updateBackgroundOnScroll,
    observeReveals: observeReveals,
    showToast: showToast,
    speakHumanFemale: speakHumanFemale
  };

  document.addEventListener('DOMContentLoaded', function () {
    initBackgroundStage();
    initCursorAnimation();
    observeReveals(document);
  });
})();
