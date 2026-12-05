/** =====================================================================
 * MR BOYLEE — ARSENAL MARKETPLACE FRONTEND v1.0
 * Vanilla JS, no dependencies. Reads data-endpoint from #ars-root.
 * Listing + search + categories + featured + pagination, plus
 * shareable detail views at ?product=PRODUCT_ID.
 * All untrusted sheet data is inserted via textContent only.
===================================================================== */
(function () {
  'use strict';

  var PER_PAGE = 12;

  var App = {
    endpoint: '',
    products: [],
    filtered: [],
    categories: [],
    query: '',
    category: 'All',
    page: 1,
    loading: true,
    error: null
  };

  function el(id) { return document.getElementById(id); }
  function isSafeUrl(u) { return /^https?:\/\//i.test(u); }
  function safeUrl(u) { return isSafeUrl(u) ? u : ''; }
  function text(v) { return String(v == null ? '' : v); }

  function formatPrice(v) {
    var s = text(v).trim();
    if (!s) return '';
    return s.charAt(0) === '$' ? s : '$' + s;
  }

  /* ================= data loading ================= */
  function load() {
    App.loading = true; App.error = null; render();
    fetch(App.endpoint, { method: 'GET', redirect: 'follow' })
      .then(function (res) {
        if (!res.ok) throw new Error('Endpoint returned HTTP ' + res.status + '.');
        return res.json();
      })
      .then(function (data) {
        if (!data || data.ok !== true || !Array.isArray(data.products)) {
          throw new Error((data && data.error) || 'Unexpected data received from the endpoint.');
        }
        App.products = data.products.map(normalize).filter(function (p) {
          return p.id && p.name;
        });
        var cats = {};
        App.products.forEach(function (p) { if (p.category) cats[p.category] = true; });
        App.categories = Object.keys(cats).sort();
        App.loading = false; App.page = 1;
        render();
        route();
      })
      .catch(function (err) {
        App.loading = false;
        App.error = (err && err.message) || 'Network error while loading products.';
        render();
      });
  }

  function normalize(p) {
    return {
      id: text(p.id).trim(),
      name: text(p.name).trim(),
      category: text(p.category).trim(),
      short: text(p.shortDescription).trim(),
      description: text(p.description).trim(),
      image: safeUrl(text(p.image).trim()),
      gallery: Array.isArray(p.gallery)
        ? p.gallery.map(function (g) { return safeUrl(text(g).trim()); }).filter(Boolean) : [],
      video: safeUrl(text(p.video).trim()),
      features: Array.isArray(p.features) ? p.features.map(text).filter(Boolean) : [],
      benefits: Array.isArray(p.benefits) ? p.benefits.map(text).filter(Boolean) : [],
      price: text(p.price).trim(),
      comparePrice: text(p.comparePrice).trim(),
      checkout: safeUrl(text(p.checkoutUrl).trim()),
      tags: text(p.tags).toLowerCase(),
      featured: !!p.featured
    };
  }

  /* ================= routing (listing <-> detail) ================= */
  function currentProductId() {
    try {
      return new URLSearchParams(window.location.search).get('product');
    } catch (e) { return null; }
  }

  function route() {
    var id = currentProductId();
    if (id) { openDetail(id, false); }
    else { closeDetail(false); }
  }

  function openDetail(id, push) {
    var p = App.products.filter(function (x) { return x.id.toLowerCase() === id.toLowerCase(); })[0];
    if (push !== false) {
      try {
        var url = new URL(window.location.href);
        url.searchParams.set('product', id);
        window.history.pushState({}, '', url);
      } catch (e) {}
    }
    renderDetail(p || null, id);
  }

  function closeDetail(push) {
    if (push !== false) {
      try {
        var url = new URL(window.location.href);
        url.searchParams.delete('product');
        window.history.pushState({}, '', url);
      } catch (e) {}
    }
    el('ars-detail').classList.add('is-hidden');
    el('ars-detail').innerHTML = '';
    el('ars-root').classList.remove('ars-mode-detail');
  }

  /* ================= video embedding ================= */
  function parseYouTube(url) {
    var m;
    if ((m = url.match(/youtube-nocookie\.com\/embed\/([\w-]{6,})/))) return m[1];
    if ((m = url.match(/youtu\.be\/([\w-]{6,})/))) return m[1];
    if ((m = url.match(/youtube\.com\/(?:watch\?[^#]*?v=|shorts\/|embed\/)([\w-]{6,})/))) return m[2];
    if ((m = url.match(/[?&]v=([\w-]{6,})/))) return m[1];
    return null;
  }

  function videoNode(url) {
    if (!isSafeUrl(url)) return null;
    var yt = parseYouTube(url);
    var wrap = document.createElement('div');
    wrap.className = 'ars-video';
    if (yt) {
      var ifr = document.createElement('iframe');
      ifr.src = 'https://www.youtube-nocookie.com/embed/' + yt + '?autoplay=1&mute=1&playsinline=1&controls=0';
      ifr.setAttribute('allowfullscreen', '');
      ifr.setAttribute('allow', 'autoplay; accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture');
      ifr.loading = 'lazy';
      ifr.title = 'Product video';
      wrap.appendChild(ifr);
      return wrap;
    }
    if (/\.(mp4|webm|ogv|ogg|mov|m4v)(\?|#|$)/i.test(url) || /cloudinary\.com/i.test(url)) {
      var v = document.createElement('video');
      v.controls = false;
      v.autoplay = true;
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.preload = 'metadata';
      v.src = url;
      wrap.appendChild(v);
      return wrap;
    }
    return null;
  }

  /* ================= listing rendering ================= */
  function applyFilters() {
    var q = App.query.trim().toLowerCase();
    App.filtered = App.products.filter(function (p) {
      if (App.category !== 'All' && p.category !== App.category) return false;
      if (!q) return true;
      return (p.name + ' ' + p.short + ' ' + p.description + ' ' + p.tags).toLowerCase().indexOf(q) !== -1;
    });
  }

  function pageCount() {
    return Math.max(1, Math.ceil(App.filtered.length / PER_PAGE));
  }

  function render() {
    applyFilters();
    if (App.page > pageCount()) App.page = pageCount();
    renderStatus(); renderCats(); renderFeatured(); renderGrid(); renderPages();
  }

  function renderStatus() {
    var s = el('ars-status');
    s.className = 'ars-status'; s.innerHTML = '';
    if (App.loading) { s.textContent = 'Loading products…'; return; }
    if (App.error) {
      s.classList.add('is-error');
      var span = document.createElement('span');
      span.textContent = 'Could not load products: ' + App.error;
      var btn = document.createElement('button');
      btn.className = 'ars-retry'; btn.type = 'button'; btn.textContent = 'Try again';
      btn.addEventListener('click', load);
      s.appendChild(span); s.appendChild(btn);
      return;
    }
    if (!App.filtered.length) {
      s.textContent = 'No products match your search. Try a different keyword or category.';
    }
  }

  function renderCats() {
    var wrap = el('ars-cats'); wrap.innerHTML = '';
    ['All'].concat(App.categories).forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ars-chip' + (App.category === c ? ' is-active' : '');
      b.textContent = c;
      b.setAttribute('aria-pressed', App.category === c ? 'true' : 'false');
      b.addEventListener('click', function () { App.category = c; App.page = 1; render(); });
      wrap.appendChild(b);
    });
  }

  function cardNode(p) {
    var card = document.createElement('article');
    card.className = 'ars-card';

    if (p.image) {
      var img = document.createElement('img');
      img.className = 'ars-card-img';
      img.loading = 'lazy'; img.src = p.image; img.alt = p.name;
      card.appendChild(img);
    }

    var body = document.createElement('div'); body.className = 'ars-card-body';
    if (p.category) {
      var c = document.createElement('p'); c.className = 'ars-card-cat'; c.textContent = p.category;
      body.appendChild(c);
    }
    var h = document.createElement('h3'); h.className = 'ars-card-name'; h.textContent = p.name;
    body.appendChild(h);
    if (p.short) {
      var d = document.createElement('p'); d.className = 'ars-card-short'; d.textContent = p.short;
      body.appendChild(d);
    }
    var foot = document.createElement('div'); foot.className = 'ars-card-foot';
    if (p.price) {
      var pr = document.createElement('span'); pr.className = 'ars-card-price'; pr.textContent = formatPrice(p.price);
      if (p.comparePrice) {
        var cp = document.createElement('span'); cp.className = 'ars-compare'; cp.textContent = formatPrice(p.comparePrice);
        pr.appendChild(cp);
      }
      foot.appendChild(pr);
    }
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'ars-card-btn'; btn.textContent = 'View Details →';
    foot.appendChild(btn);
    body.appendChild(foot);
    card.appendChild(body);

    card.addEventListener('click', function () { openDetail(p.id, true); });
    return card;
  }

  function renderFeatured() {
    var sec = el('ars-featured'); sec.innerHTML = '';
    if (App.loading || App.error) return;
    var featured = App.products.filter(function (p) { return p.featured; });
    if (!featured.length) return;
    var title = document.createElement('h2'); title.className = 'ars-sec-title'; title.textContent = 'Featured';
    var grid = document.createElement('div'); grid.className = 'ars-featured-grid';
    featured.forEach(function (p) { grid.appendChild(cardNode(p)); });
    sec.appendChild(title); sec.appendChild(grid);
  }

  function renderGrid() {
    var grid = el('ars-grid'); grid.innerHTML = '';
    if (App.loading || App.error || !App.filtered.length) return;
    var start = (App.page - 1) * PER_PAGE;
    App.filtered.slice(start, start + PER_PAGE).forEach(function (p) {
      grid.appendChild(cardNode(p));
    });
  }

  function renderPages() {
    var nav = el('ars-pages'); nav.innerHTML = '';
    var total = pageCount();
    if (App.loading || App.error || App.filtered.length === 0 || total <= 1) return;
    function mk(label, page, active) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'ars-page' + (active ? ' is-active' : '');
      b.textContent = label;
      if (!active) b.addEventListener('click', function () {
        App.page = page; render();
        el('ars-root').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      nav.appendChild(b);
    }
    if (App.page > 1) mk('‹ Prev', App.page - 1, false);
    for (var p = 1; p <= total; p++) mk(String(p), p, p === App.page);
    if (App.page < total) mk('Next ›', App.page + 1, false);
  }

  function buildMediaSlideshow(p) {
    var media = document.createElement('div');
    media.className = 'ars-media';

    var slides = [];
    var videoSlideIndex = -1;
    var slideVideo = null;
    var slideIframe = null;
    var pausedIframeSrc = '';

    var vid = videoNode(p.video);
    if (vid) {
      var vidSlide = document.createElement('div');
      vidSlide.className = 'ars-slide ars-video-slide';
      vidSlide.appendChild(vid);
      videoSlideIndex = slides.length;
      slides.push(vidSlide);

      slideVideo = vid.querySelector('video');
      if (slideVideo) {
        slideVideo.controls = false;
        slideVideo.removeAttribute('controls');
        slideVideo.autoplay = true;
        slideVideo.muted = true;
        slideVideo.loop = true;
        slideVideo.playsInline = true;
        slideVideo.play().catch(function () {});
      }

      slideIframe = vid.querySelector('iframe');
      if (slideIframe) {
        pausedIframeSrc = slideIframe.src.replace(/([?&])autoplay=1(&|$)/, function (_, prefix, suffix) {
          return suffix ? prefix : '';
        });
      }
    }

    if (p.image) {
      var mainSlide = document.createElement('div');
      mainSlide.className = 'ars-slide';
      var img = document.createElement('img');
      img.className = 'ars-main-img';
      img.src = p.image;
      img.alt = p.name;
      mainSlide.appendChild(img);
      slides.push(mainSlide);
    }

    p.gallery.forEach(function (g) {
      var galSlide = document.createElement('div');
      galSlide.className = 'ars-slide';
      var gi = document.createElement('img');
      gi.className = 'ars-gallery-img';
      gi.loading = 'lazy';
      gi.src = g;
      gi.alt = p.name + ' — screenshot';
      galSlide.appendChild(gi);
      slides.push(galSlide);
    });

    if (slides.length > 0) {
      var slideshow = document.createElement('div');
      slideshow.className = 'ars-slideshow';

      var track = document.createElement('div');
      track.className = 'ars-slides-track';
      slides.forEach(function (s) { track.appendChild(s); });
      slideshow.appendChild(track);

      var currentIndex = 0;
      var dots = [];
      var dotsContainer = null;

      if (slides.length > 1) {
        var prevBtn = document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.className = 'ars-slide-btn prev';
        prevBtn.textContent = '❮';

        var nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'ars-slide-btn next';
        nextBtn.textContent = '❯';

        dotsContainer = document.createElement('div');
        dotsContainer.className = 'ars-slide-dots';

        slides.forEach(function (_, i) {
          var dot = document.createElement('button');
          dot.type = 'button';
          dot.className = 'ars-slide-dot' + (i === 0 ? ' active' : '');
          dot.addEventListener('click', function () { moveToSlide(i); });
          dotsContainer.appendChild(dot);
          dots.push(dot);
        });

        function moveToSlide(index) {
          var prevIndex = currentIndex;
          currentIndex = Math.max(0, Math.min(index, slides.length - 1));
          track.style.transform = 'translateX(-' + (currentIndex * 100) + '%)';
          dots.forEach(function (dot, i) {
            dot.classList.toggle('active', i === currentIndex);
          });

          if (videoSlideIndex !== -1 && prevIndex === videoSlideIndex && currentIndex !== videoSlideIndex) {
            if (slideVideo) {
              slideVideo.pause();
            }
            if (slideIframe && pausedIframeSrc) {
              slideIframe.src = '';
            }
          }

          if (videoSlideIndex !== -1 && currentIndex === videoSlideIndex && slideIframe && pausedIframeSrc && !slideIframe.src) {
            slideIframe.src = pausedIframeSrc;
          }
        }

        nextBtn.addEventListener('click', function () {
          moveToSlide(currentIndex < slides.length - 1 ? currentIndex + 1 : 0);
        });
        prevBtn.addEventListener('click', function () {
          moveToSlide(currentIndex > 0 ? currentIndex - 1 : slides.length - 1);
        });

        slideshow.appendChild(prevBtn);
        slideshow.appendChild(nextBtn);
        slideshow.appendChild(dotsContainer);
      }

      media.appendChild(slideshow);
    }

    return media;
  }

  /* ================= detail rendering ================= */
  function renderDetail(p, requestedId) {
    var d = el('ars-detail'); d.innerHTML = '';
    el('ars-root').classList.add('ars-mode-detail');

    var back = document.createElement('button');
    back.className = 'ars-back'; back.type = 'button'; back.textContent = '← All products';
    back.addEventListener('click', function () { closeDetail(true); });
    d.appendChild(back);

    if (!p) {
      var nf = document.createElement('div'); nf.className = 'ars-notfound';
      var h = document.createElement('h3'); h.textContent = 'Product not found';
      var msg = document.createElement('p');
      msg.textContent = 'No active product with ID "' + requestedId + '". It may have been unpublished or the link is incorrect.';
      var back2 = document.createElement('button');
      back2.className = 'ars-back'; back2.type = 'button'; back2.textContent = '← All products';
      back2.addEventListener('click', function () { closeDetail(true); });
      nf.appendChild(h); nf.appendChild(msg); nf.appendChild(back2);
      d.appendChild(nf);
      d.classList.remove('is-hidden');
      return;
    }

    var wrap = document.createElement('div'); wrap.className = 'ars-detail-wrap';
    wrap.appendChild(buildMediaSlideshow(p));

    var info = document.createElement('div'); info.className = 'ars-info';
    if (p.category) {
      var cat = document.createElement('p'); cat.className = 'ars-d-cat'; cat.textContent = p.category;
      info.appendChild(cat);
    }
    var name = document.createElement('h2'); name.className = 'ars-d-name'; name.textContent = p.name;
    info.appendChild(name);
    if (p.price) {
      var pr = document.createElement('p'); pr.className = 'ars-d-price'; pr.textContent = formatPrice(p.price);
      if (p.comparePrice) {
        var cp = document.createElement('span'); cp.className = 'ars-compare'; cp.textContent = formatPrice(p.comparePrice);
        pr.appendChild(cp);
      }
      info.appendChild(pr);
    }
    if (p.short) {
      var sh = document.createElement('p'); sh.className = 'ars-d-short'; sh.textContent = p.short;
      info.appendChild(sh);
    }
    if (p.description) {
      var desc = document.createElement('div'); desc.className = 'ars-d-desc';
      p.description.split(/\r?\n/).forEach(function (para) {
        if (!para.trim()) return;
        var pp = document.createElement('p'); pp.textContent = para;
        desc.appendChild(pp);
      });
      info.appendChild(desc);
    }
    function listBlock(title, items) {
      if (!items.length) return;
      var blk = document.createElement('div'); blk.className = 'ars-d-block';
      var h4 = document.createElement('h4'); h4.textContent = title;
      var ul = document.createElement('ul');
      items.forEach(function (it) {
        var li = document.createElement('li'); li.textContent = it; ul.appendChild(li);
      });
      blk.appendChild(h4); blk.appendChild(ul); info.appendChild(blk);
    }
    listBlock('Features', p.features);
    listBlock("Why you'll love it", p.benefits);

    if (p.checkout) {
      var buy = document.createElement('a');
      buy.className = 'ars-d-buy'; buy.href = p.checkout; buy.target = '_blank'; buy.rel = 'noopener';
      buy.textContent = (p.price ? 'Buy Now — ' + formatPrice(p.price) : 'Buy Now') + ' →';
      info.appendChild(buy);
      var note = document.createElement('p'); note.className = 'ars-d-note';
      note.textContent = 'Secure checkout and instant delivery via Lemon Squeezy.';
      info.appendChild(note);
    }
    wrap.appendChild(info);
    d.appendChild(wrap);
    d.classList.remove('is-hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ================= events + init ================= */
  var debounce;
  function init() {
    var root = el('ars-root');
    if (!root) return;
    App.endpoint = text(root.getAttribute('data-endpoint')).trim();

    var search = el('ars-search');
    if (search) {
      search.addEventListener('input', function (e) {
        clearTimeout(debounce);
        debounce = setTimeout(function () { App.query = e.target.value; App.page = 1; render(); }, 200);
      });
    }
    window.addEventListener('popstate', route);

    if (!App.endpoint || App.endpoint.indexOf('PASTE_YOUR') !== -1) {
      App.loading = false;
      App.error = 'The Arsenal endpoint URL is not configured on the page yet.';
      render();
      return;
    }
    load();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
