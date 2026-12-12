/* Family Digital Locker: installed web app. Generated from the Apps Script page code. */
if (window.top !== window.self) { document.documentElement.style.display = 'none'; }   // never run inside someone else's frame
(function () {
  'use strict';
  var TITLES = { member: 'Family member', dashboard: 'Dashboard', upload: 'Upload', search: 'Search', family: 'Family',
    expiry: 'Expiry Tracker', reports: 'Reports', settings: 'Settings' };
  var SOON = {};
  var state = { counts: {}, members: [], showInactive: false, editing: '', shortTouched: false, photos: {}, photoFor: '' };

  function $(s) { return document.querySelector(s); }
  function $$(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /** Calls a function on the server (Apps Script) through the signed-in API and returns a Promise. */
  function api(fn) {
    var args = Array.prototype.slice.call(arguments, 1);
    if (configMissing()) return Promise.reject(new Error('The app is not set up yet. Edit config.js as described in the README.'));
    if (!session.token) return Promise.reject(new Error('Please sign in.'));
    return post({ fn: fn, args: args, token: session.token });
  }

  var toastTimer;
  function toast(msg, isErr) {
    var t = $('#toast');
    t.textContent = msg;
    t.className = 'toast' + (isErr ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 4000);
  }

  function show(view) {
    $$('.view').forEach(function (v) { v.classList.add('hidden'); });
    if (SOON[view]) {
      $('#view-soon').classList.remove('hidden');
      $('#soon-text').textContent = TITLES[view] + ' arrives in Phase ' + SOON[view] + '.';
    } else {
      $('#view-' + view).classList.remove('hidden');
    }
    $$('.nav button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-view') === (view === 'member' ? 'family' : view)); });
    $('#title').textContent = TITLES[view];
    mv.visible = view === 'member';
    if (view === 'upload') initUpload();
    if (view === 'search') initSearch();
    if (view === 'expiry') loadExpiry();
    if (view === 'settings') initSettings();
    if (view === 'reports') showReportTab(rp.tab);
  }

  function initials(name) {
    return String(name).split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('');
  }

  function sharedCard() {
    return '<article class="member shared" data-id="SHARED"><div class="avatar">FS</div>' +
      '<div class="info"><h3>Family shared</h3><p>Documents that belong to the whole family</p>' +
      '<p>' + plural(state.counts.SHARED || 0, 'document') + '</p></div>' +
      '<div class="actions"><button class="btn small" data-act="docs" data-id="SHARED">Documents</button></div></article>';
  }

  function renderMembers() {
    var list = state.members.filter(function (m) { return state.showInactive || m.Status === 'Active'; });
    var el = $('#members');
    if (!list.length) {
      el.innerHTML = sharedCard() + '<div class="empty">No family members yet. Select “Add member” to create the first one.</div>';
      return;
    }
    el.innerHTML = sharedCard() + list.map(function (m) {
      var active = m.Status === 'Active';
      return '<article class="member' + (active ? '' : ' inactive') + '" data-id="' + esc(m.Member_ID) + '">' +
        '<div class="avatar">' + (state.photos[m.Member_ID] ? '<img alt="" src="' + state.photos[m.Member_ID] + '">' : esc(initials(m.Full_Name))) + '</div>' +
        '<div class="info"><h3>' + esc(m.Full_Name) + (active ? '' : '<span class="badge">Inactive</span>') + '</h3>' +
        '<p>' + esc(m.Relationship) + (m.DOB ? ', born ' + esc(m.DOB) : '') + '</p>' +
        '<p>' + plural(state.counts[m.Member_ID] || 0, 'document') + ', file prefix ' + esc(m.Short_Name) + '</p>' +
        '<p>' + (m.Notification_Email || m.Email ? 'Reminders go to ' + esc(m.Notification_Email || m.Email) : 'No email saved, so reminders go to you') + '</p></div>' +
        '<div class="actions">' +
        '<button class="btn small" data-act="docs" data-id="' + esc(m.Member_ID) + '">Documents</button>' +
        '<button class="btn small ghost" data-act="photo" data-id="' + esc(m.Member_ID) + '">Photo</button>' +
        '<button class="btn small ghost" data-act="edit" data-id="' + esc(m.Member_ID) + '">Edit</button>' +
        '<button class="btn small ghost" data-act="toggle" data-id="' + esc(m.Member_ID) + '">' + (active ? 'Deactivate' : 'Activate') + '</button>' +
        '</div></article>';
    }).join('');
  }

  function refresh(keepUpload) {
    return Promise.all([api('getBootstrap'), api('listMembers'), api('getRecentDocuments'), api('getMemberPhotos')]).then(function (res) {
      var b = res[0];
      state.members = res[1];
      state.photos = res[3] || {};
      state.counts = b.docCounts || {};
      renderRecent(res[2]);
      if (!keepUpload) up.opts = null;
      state.user = b.user;
      setAutoLock(b.autoLockMinutes);
      $('#user').textContent = b.user + ' · ' + b.version;
      $('#stat-members').textContent = b.activeMembers;
      $('#stat-docs').textContent = b.documents;
      $('#stat-soon').textContent = b.expiringSoon;
      $('#stat-expired').textContent = b.expired;
      var sel = $('#f-rel');
      if (!sel.options.length) {
        sel.innerHTML = '<option value="">Select…</option>' + b.relationships.map(function (r) {
          return '<option>' + esc(r) + '</option>';
        }).join('');
      }
      renderMembers();
    }).catch(function (e) { toast(e.message, true); });
  }

  /* ---------- member dialog ---------- */
  function formError(msg) {
    var p = $('#formError');
    p.textContent = msg || '';
    p.classList.toggle('hidden', !msg);
  }

  function openMember(m) {
    state.editing = m ? m.Member_ID : '';
    state.shortTouched = !!m;
    $('#mTitle').textContent = m ? 'Edit member' : 'Add member';
    $('#f-name').value = m ? m.Full_Name : '';
    $('#f-short').value = m ? m.Short_Name : '';
    $('#f-rel').value = m ? m.Relationship : '';
    $('#f-dob').value = m ? m.DOB : '';
    $('#f-contact').value = m ? m.Contact : '';
    $('#f-email').value = m ? m.Email : '';
    $('#f-notify').value = m ? m.Notification_Email : '';
    $('#f-notes').value = m ? m.Notes : '';
    formError('');
    $('#memberModal').classList.remove('hidden');
    $('#f-name').focus();
  }

  function closeMember() { $('#memberModal').classList.add('hidden'); }

  function saveMember() {
    var p = {
      memberId: state.editing, fullName: $('#f-name').value, shortName: $('#f-short').value,
      relationship: $('#f-rel').value, dob: $('#f-dob').value, contact: $('#f-contact').value,
      email: $('#f-email').value, notifyEmail: $('#f-notify').value, notes: $('#f-notes').value
    };
    if (!p.fullName.trim() || !p.relationship) { formError('Enter the full name and choose a relationship.'); return; }
    var btn = $('#mSave');
    btn.disabled = true;
    btn.textContent = 'Saving…';
    formError('');
    api('saveMember', p).then(function () {
      closeMember();
      toast(state.editing ? 'Member updated.' : 'Member added. Their Drive folders are ready.');
      return refresh();
    }).catch(function (e) { formError(e.message); })
      .then(function () { btn.disabled = false; btn.textContent = 'Save member'; });
  }

  function ask(msg) {
    return new Promise(function (resolve) {
      var o = $('#confirmModal');
      $('#confirmText').textContent = msg;
      o.classList.remove('hidden');
      function done(v) { o.classList.add('hidden'); resolve(v); }
      $('#confirmYes').onclick = function () { done(true); };
      $('#confirmNo').onclick = function () { done(false); };
    });
  }

  /* ---------- recent documents ---------- */
  function renderRecent(list) {
    state.recent = list || [];
    $('#recent').innerHTML = list && list.length ? list.map(function (d) {
      var rid = esc(d.id);
      return '<div class="rrow"><b>' + esc(d.name) + '</b><span>' + esc(d.member) + ', ' + esc(d.type) +
        '</span><span class="muted">' + esc(d.date) + '</span><span class="actions">' +
        '<button class="btn small ghost" data-ract="view" data-id="' + rid + '">View</button>' +
        '<button class="btn small ghost" data-ract="share" data-id="' + rid + '">Share</button></span></div>';
    }).join('') : '<div class="empty">Nothing uploaded yet. Choose “Upload a document” to add the first one.</div>';
  }

  /* ---------- upload ---------- */
  var up = { opts: null, files: [], busy: false, stop: false, pendingMember: '', prefix: '' };
  var PARTS = ['', 'Front', 'Back', 'Page 1', 'Page 2', 'Page 3', 'Page 4', 'Page 5', 'Page 6'];

  function opt(v) { return '<option>' + esc(v) + '</option>'; }
  function getScope() { var r = document.querySelector('input[name=scope]:checked'); return r ? r.value : 'Personal'; }
  function setScope(v) {
    $$('input[name=scope]').forEach(function (r) { r.checked = r.value === v; });
    $('#u-member-wrap').classList.toggle('hidden', v === 'Family Shared');
  }
  function fmtSize(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function uErr(msg) { var p = $('#u-error'); p.textContent = msg || ''; p.classList.toggle('hidden', !msg); }

  function initUpload() {
    if (up.opts) { applyPendingMember(); return; }
    api('getUploadOptions').then(function (o) {
      up.opts = o;
      $('#u-member').innerHTML = o.members.length
        ? '<option value="">Select…</option>' + o.members.map(function (m) {
            return '<option value="' + esc(m.id) + '" data-name="' + esc(m.name) + '">' + esc(m.name) + ' (' + esc(m.rel) + ')</option>';
          }).join('')
        : '<option value="">Add a family member first</option>';
      var cats = [];
      o.types.forEach(function (t) { if (cats.indexOf(t.category) < 0) cats.push(t.category); });
      $('#u-cat').innerHTML = '<option value="">Select…</option>' + cats.map(opt).join('');
      $('#u-limits').textContent = 'Up to ' + o.maxMb + ' MB each (' + o.allowedExt.join(', ') + '). You can also drop files here.';
      fillTypes();
      applyPendingMember();
    }).catch(function (e) { toast(e.message, true); });
  }

  function currentType() {
    var cat = $('#u-cat').value, name = $('#u-type').value;
    return (up.opts && up.opts.types.filter(function (t) { return t.category === cat && t.name === name; })[0]) || null;
  }

  function fillTypes() {
    var cat = $('#u-cat').value;
    var list = up.opts ? up.opts.types.filter(function (t) { return t.category === cat; }) : [];
    $('#u-type').innerHTML = '<option value="">Select…</option>' + list.map(function (t) { return opt(t.name); }).join('');
    onTypeChange();
  }

  function onTypeChange() {
    var t = currentType();
    var hint = '';
    if (t) {
      if (t.scope === 'Family Shared') setScope('Family Shared');
      $('#u-remind').checked = !!t.hasExpiry;
      if (t.sensitive) hint = 'Sensitive document: keep full ID numbers out of the name, notes and tags.';
    }
    $('#u-hint').textContent = hint;
    updateNamePrefix();
  }

  function checkFile(f) {
    var ext = f.name.indexOf('.') > -1 ? f.name.split('.').pop().toLowerCase() : '';
    if (up.opts && up.opts.allowedExt.indexOf(ext) < 0) return 'Not allowed: .' + ext + ' files.';
    if (up.opts && f.size > up.opts.maxMb * 1048576) return 'Larger than ' + up.opts.maxMb + ' MB.';
    if (!f.size) return 'The file is empty.';
    return '';
  }

  function addFiles(list) {
    up.files = up.files.filter(function (x) { return x.status !== 'done'; });
    Array.prototype.forEach.call(list, function (f) {
      var bad = checkFile(f);
      up.files.push({ file: f, part: '', status: bad ? 'error' : 'ready', msg: bad, allowDup: false });
    });
    var ready = up.files.filter(function (x) { return x.status === 'ready'; });
    if (ready.length > 1) ready.forEach(function (x, i) { x.part = i < 6 ? 'Page ' + (i + 1) : ''; });
    renderFiles();
  }

  var LABELS = { ready: 'Ready', uploading: 'Uploading…', done: 'Saved', failed: 'Failed', error: 'Not allowed', dup: 'Duplicate', merged: 'Part of a PDF' };

  function renderFiles() {
    updateCombineUi();
    $('#u-list').innerHTML = up.files.map(function (x, i) {
      var editable = !up.busy && (x.status === 'ready' || x.status === 'failed' || x.status === 'dup');
      var sel = '<select data-part="' + i + '"' + (editable ? '' : ' disabled') + '>' + PARTS.map(function (p) {
        return '<option value="' + esc(p) + '"' + (p === x.part ? ' selected' : '') + '>' + (p || 'Single file') + '</option>';
      }).join('') + '</select>';
      var mv = editable ? '<button class="btn small ghost" data-up="' + i + '" aria-label="Move up">↑</button><button class="btn small ghost" data-down="' + i + '" aria-label="Move down">↓</button>' : '';
      var act = x.status === 'dup' && !up.busy ? '<button class="btn small ghost" data-dup="' + i + '">Upload anyway</button>' : '';
      var rm = (editable || x.status === 'error' || x.status === 'done') && !up.busy
        ? '<button class="btn small ghost" data-rm="' + i + '">Remove</button>' : '';
      return '<div class="frow ' + x.status + '"><div class="fname"><b>' + esc(x.file ? x.file.name : x.name) + '</b><span class="muted">' +
        (x.file ? fmtSize(x.file.size) : 'PDF') + ', ' + LABELS[x.status] + '</span>' + (x.msg ? '<span class="fmsg">' + esc(x.msg) + '</span>' : '') +
        '</div>' + (x.status === 'error' || x.status === 'merged' ? '' : sel) + mv + act + rm + '</div>';
    }).join('');
  }

  /* ---------- helper libraries (loaded from cdnjs only when needed) ---------- */
  var libs = {};
  function loadScript(url) {
    if (libs[url]) return libs[url];
    libs[url] = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = url; s.onload = resolve;
      s.onerror = function () { delete libs[url]; reject(new Error('could not load a helper library, check your internet connection')); };
      document.head.appendChild(s);
    });
    return libs[url];
  }
  var PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  var JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';

  function isImg(name) { return /\.(jpe?g|png)$/i.test(name); }
  function toBytes(b64) {
    var bin = atob(b64), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }
  function bufToB64(buf) {
    var b = new Uint8Array(buf), s = '', CH = 0x8000;
    for (var i = 0; i < b.length; i += CH) s += String.fromCharCode.apply(null, b.subarray(i, i + CH));
    return btoa(s);
  }

  /** Draws every page of a PDF onto canvases inside box (first 25 pages). */
  function renderPdf(b64, box) {
    var tk = view.token;
    loadScript(PDFJS + 'pdf.min.js').then(function () {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
      return window.pdfjsLib.getDocument({ data: toBytes(b64) }).promise;
    }).then(function (pdf) {
      if (view.token !== tk) return null;
      box.innerHTML = '';
      var n = Math.min(pdf.numPages, 25), chain = Promise.resolve();
      var width = Math.max(280, (box.clientWidth || 600) - 8), dpr = window.devicePixelRatio || 1;
      function drawPage(p) {
        chain = chain.then(function () {
          if (view.token !== tk) return null;
          return pdf.getPage(p).then(function (page) {
            var scale = width / page.getViewport({ scale: 1 }).width;
            var vp = page.getViewport({ scale: scale * dpr });
            var c = document.createElement('canvas');
            c.width = vp.width; c.height = vp.height;
            c.style.width = (vp.width / dpr) + 'px';
            box.appendChild(c);
            return page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
          });
        });
      }
      for (var p = 1; p <= n; p++) drawPage(p);
      return chain.then(function () {
        if (view.token === tk && pdf.numPages > n) {
          box.insertAdjacentHTML('beforeend', '<p class="muted">Showing the first ' + n + ' of ' + pdf.numPages + ' pages. Download for the rest.</p>');
        }
      });
    }).catch(function (e) {
      if (view.token === tk) box.innerHTML = '<div class="empty">This PDF could not be displayed here (' + esc(e.message || e) + '). Use Download.</div>';
    });
  }

  function imgToJpeg(file, maxDim, quality) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var s = Math.min(1, maxDim / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
        var g = c.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve({ data: c.toDataURL('image/jpeg', quality), w: c.width, h: c.height });
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('"' + file.name + '" could not be read as an image.')); };
      img.src = url;
    });
  }

  function makePdf(items, maxDim, quality) {
    var doc = null, chain = Promise.resolve();
    items.forEach(function (it) {
      chain = chain.then(function () { return imgToJpeg(it.file, maxDim, quality); }).then(function (im) {
        var land = im.w > im.h, pw = land ? 297 : 210, ph = land ? 210 : 297, m = 8;
        var k = Math.min((pw - 2 * m) / im.w, (ph - 2 * m) / im.h), w = im.w * k, h = im.h * k;
        if (!doc) doc = new window.jspdf.jsPDF({ orientation: land ? 'l' : 'p', unit: 'mm', format: 'a4' });
        else doc.addPage('a4', land ? 'l' : 'p');
        doc.addImage(im.data, 'JPEG', (pw - w) / 2, (ph - h) / 2, w, h);
      });
    });
    return chain.then(function () { return doc.output('arraybuffer'); });
  }

  /** Combines images into one PDF and returns it as base64; compresses harder if over the size limit. */
  function buildPdf(items, maxBytes) {
    return loadScript(JSPDF).then(function () { return makePdf(items, 2000, 0.85); }).then(function (buf) {
      if (buf.byteLength <= maxBytes) return buf;
      return makePdf(items, 1400, 0.65).then(function (b2) {
        if (b2.byteLength > maxBytes) throw new Error('The combined PDF is over the size limit even after compression. Combine fewer pages at a time.');
        return b2;
      });
    }).then(bufToB64);
  }

  function updateCombineUi() {
    var n = up.files.filter(function (x) { return x.file && isImg(x.file.name) && (x.status === 'ready' || x.status === 'failed'); }).length;
    $('#u-combine-wrap').classList.toggle('hidden', n < 1);
    if (n < 1 && !up.files.some(function (x) { return x.merge; })) $('#u-combine').checked = false;
  }

  function readB64(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(',')[1] || ''); };
      r.onerror = function () { reject(new Error('Could not read the file.')); };
      r.readAsDataURL(file);
    });
  }

  function setBusyUi(b) {
    $('#u-go').disabled = b;
    $('#u-go').textContent = b ? 'Uploading…' : 'Upload';
    $('#u-cancel').classList.toggle('hidden', !b);
    $('#u-bar').classList.toggle('hidden', !b);
    if (b) $('#u-fill').style.width = '0';
  }

  function startUpload() {
    if (up.busy) return;
    var t = currentType(), scope = getScope(), err = '';
    var queue = up.files.filter(function (x) { return x.status === 'ready' || x.status === 'failed'; });
    if (!t) err = 'Choose a category and a document type.';
    else if (scope === 'Personal' && !$('#u-member').value) err = 'Choose a family member.';
    else if ($('#u-remind').checked && !$('#u-expiry').value) err = 'Add an expiry date to turn on the reminder.';
    else if (!queue.length) err = 'Choose at least one file to upload.';
    uErr(err);
    if (err) return;

    var base = {
      scope: scope, memberId: $('#u-member').value, category: t.category, type: t.name,
      docName: $('#u-name').value, issueDate: $('#u-issue').value, expiryDate: $('#u-expiry').value,
      authority: $('#u-auth').value, notes: $('#u-notes').value, tags: $('#u-tags').value,
      reminder: $('#u-remind').checked
    };
    var maxBytes = (up.opts ? up.opts.maxMb : 20) * 1048576;
    if ($('#u-combine').checked) {
      var imgs = queue.filter(function (x) { return x.file && isImg(x.file.name); });
      if (imgs.length) {
        var pdfName = (($('#u-name').value || t.name).replace(/[\\\/:*?"<>|]+/g, ' ').trim().slice(0, 120) || 'Document') + '.pdf';
        var mergeItem = { file: null, name: pdfName, size: 0, part: '', status: 'ready', allowDup: false, merge: imgs,
          msg: 'Combines ' + imgs.length + (imgs.length === 1 ? ' image' : ' images') + ' into one PDF' };
        up.files.splice(up.files.indexOf(imgs[0]), 0, mergeItem);
        imgs.forEach(function (x) { x.status = 'merged'; x.msg = 'Included in ' + pdfName; });
        queue = queue.filter(function (x) { return imgs.indexOf(x) < 0; });
        queue.unshift(mergeItem);
      }
    }
    var total = queue.length, done = 0;
    up.busy = true; up.stop = false;
    setBusyUi(true);

    function finish() {
      up.busy = false;
      setBusyUi(false);
      showUploadDone();
      renderFiles();
      refresh(true);
    }

    (function next() {
      var item = queue.shift();
      if (!item || up.stop) { finish(); return; }
      item.status = 'uploading'; item.msg = '';
      renderFiles();
      (item.merge ? buildPdf(item.merge, maxBytes) : readB64(item.file)).then(function (b64) {
        var payload = Object.assign({}, base, { allowDuplicate: item.allowDup,
          file: { name: item.file ? item.file.name : item.name, part: item.part, data: b64 } });
        return api('uploadDocument', payload);
      }).then(function (r) {
        item.status = 'done'; item.msg = 'Saved as ' + r.storedName;
        if (item.merge) up.files = up.files.filter(function (x) { return x.status !== 'merged'; });
      }).catch(function (e) {
        if (e.message.indexOf('DUPLICATE|') > -1) {
          item.status = 'dup'; item.msg = 'Already uploaded as ' + e.message.split('DUPLICATE|')[1];
        } else if (item.merge) {
          item.merge.forEach(function (x) { x.status = 'ready'; x.msg = ''; });
          up.files = up.files.filter(function (y) { return y !== item; });
          uErr(e.message);
        } else { item.status = 'failed'; item.msg = e.message; }
      }).then(function () {
        done++;
        $('#u-fill').style.width = Math.round(done / total * 100) + '%';
        renderFiles();
        next();
      });
    })();
  }

  function resetUpload() {
    if (up.busy) return;
    up.files = [];
    ['#u-name', '#u-issue', '#u-expiry', '#u-auth', '#u-tags', '#u-notes'].forEach(function (s) { $(s).value = ''; });
    $('#u-remind').checked = false;
    $('#u-combine').checked = false;
    up.prefix = ''; sc.count = 0; updateNamePrefix();
    uErr('');
    renderFiles();
  }

  /* ---------- search ---------- */
  var sr = { types: null, items: [], current: null, seq: 0 };
  var view = { url: '' };

  function errToast(e) { toast(e.message, true); }

  function initSearch() {
    var cur = $('#s-member').value;
    $('#s-member').innerHTML = '<option value="">All members</option><option value="SHARED">Family shared</option>' +
      state.members.map(function (m) { return '<option value="' + esc(m.Member_ID) + '">' + esc(m.Full_Name) + '</option>'; }).join('');
    $('#s-member').value = cur;
    if (sr.types) { runSearch(); return; }
    api('getSearchOptions').then(function (t) {
      sr.types = t;
      var cats = [];
      t.forEach(function (x) { if (cats.indexOf(x.category) < 0) cats.push(x.category); });
      $('#s-cat').innerHTML = '<option value="">All categories</option>' + cats.map(opt).join('');
      fillSearchTypes();
      runSearch();
    }).catch(errToast);
  }

  function fillSearchTypes() {
    var cat = $('#s-cat').value;
    var list = sr.types ? sr.types.filter(function (x) { return !cat || x.category === cat; }) : [];
    $('#s-type').innerHTML = '<option value="">All types</option>' + list.map(function (x) { return opt(x.name); }).join('');
  }

  function runSearch() {
    if (mv.visible) { loadMemberDocs(); return; }
    var f = { text: $('#s-q').value, memberId: $('#s-member').value, category: $('#s-cat').value, type: $('#s-type').value,
      expiry: $('#s-exp').value, status: $('#s-status').value, favOnly: $('#s-fav').checked,
      from: $('#s-from').value, to: $('#s-to').value };
    var seq = ++sr.seq;
    $('#s-count').textContent = 'Searching…';
    api('searchDocuments', f).then(function (r) {
      if (seq !== sr.seq) return;
      sr.items = r.items;
      $('#s-count').textContent = r.total + (r.total === 1 ? ' document' : ' documents') +
        (r.total > r.items.length ? ' (showing the first ' + r.items.length + ')' : '');
      $('#s-results').innerHTML = r.items.length ? r.items.map(docCard).join('')
        : '<div class="empty">No documents match. Try fewer words or clear the filters.</div>';
    }).catch(function (e) { $('#s-count').textContent = ''; errToast(e); });
  }

  function tag(cls, t) { return '<span class="tag ' + cls + '">' + esc(t) + '</span>'; }

  function docCard(d) {
    var tags = '';
    if (d.expiryState === 'expired') tags += tag('bad', 'Expired ' + Math.abs(d.daysLeft) + (Math.abs(d.daysLeft) === 1 ? ' day' : ' days') + ' ago');
    else if (d.expiryState === 'soon') tags += tag('warn', d.daysLeft === 0 ? 'Expires today' : 'Expires in ' + d.daysLeft + (d.daysLeft === 1 ? ' day' : ' days'));
    if (d.sensitive) tags += tag('', 'Sensitive');
    if (d.status === 'Archived') tags += tag('', 'Archived');
    if (d.version > 1) tags += tag('', 'Version ' + d.version);
    var id = esc(d.id);
    function b(a, label, ghost) { return '<button class="btn small' + (ghost ? ' ghost' : '') + '" data-act="' + a + '" data-id="' + id + '">' + label + '</button>'; }
    return '<article class="doc">' +
      '<button class="star' + (d.favourite ? ' on' : '') + '" data-act="fav" data-id="' + id + '" aria-label="' + (d.favourite ? 'Remove favourite' : 'Mark favourite') + '">' + (d.favourite ? '★' : '☆') + '</button>' +
      '<div class="dinfo"><h3>' + esc(d.name) + '</h3><p>' + esc(d.member) + ', ' + esc(d.type) + '</p>' +
      '<p class="muted">Uploaded ' + esc(d.uploadDate) + (d.expiryDate ? ', expires ' + esc(d.expiryDate) : '') + ', ' +
      esc(String(d.format).toUpperCase()) + ', ' + fmtSize(d.size) + '</p><div>' + tags + '</div></div>' +
      '<div class="actions">' + b('view', 'View') + b('download', 'Download', true) + b('share', 'Share', true) + b('edit', 'Edit', true) +
      (d.status === 'Archived' ? b('restore', 'Restore', true) : b('archive', 'Archive', true)) + b('delete', 'Delete', true) + '</div></article>';
  }

  function toBlob(r) {
    var bin = atob(r.data), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: r.mime });
  }

  function saveBlob(blob, name) {
    var u = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = u; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
  }

  /** Fetches the file from the server. */
  function fetchFile(d, mode, versionId) {
    return api('getDocumentFile', d.id, true, versionId || '', mode);
  }

  function openFile(d, mode) {
    fetchFile(d, mode).then(function (r) {
      if (!r) return;
      var blob = toBlob(r);
      if (mode === 'download') { saveBlob(blob, r.name); toast('Downloaded ' + r.name); return; }
      showPreview(d, r, blob);
    }).catch(errToast);
  }

  function showPreview(d, r, blob) {
    closePreview();
    view.url = URL.createObjectURL(blob); view.blob = blob; view.name = r.name; view.doc = d; view.r = r;
    $('#vTitle').textContent = d.name;
    var b = $('#vBody');
    if (/^image\//.test(r.mime)) b.innerHTML = '<img alt="" src="' + view.url + '">';
    else if (r.mime === 'application/pdf') { b.innerHTML = '<div class="empty">Loading preview…</div>'; renderPdf(r.data, b); }
    else b.innerHTML = '<div class="empty">Preview is not available for this file type. Use Download.</div>';
    $('#viewModal').classList.remove('hidden');
  }

  function closePreview() {
    if (view.url) URL.revokeObjectURL(view.url);
    view.token = (view.token || 0) + 1;
    view.url = ''; $('#vBody').innerHTML = ''; $('#viewModal').classList.add('hidden');
  }

  /** Refreshes whichever list is showing (search, a person's documents, or expiry) after a document is deleted, archived or restored. */
  function afterDocChange() {
    $('#docModal').classList.add('hidden');
    if (!$('#view-expiry').classList.contains('hidden')) loadExpiry(); else runSearch();   // runSearch reloads a person's list when that page is open
    refresh(true);
  }

  function docAction(a, d) {
    if (a === 'share') return shareDoc(d);
    if (a === 'view' || a === 'download') return openFile(d, a);
    if (a === 'edit') return openDoc(d);
    if (a === 'fav') return api('setFavourite', d.id, !d.favourite).then(runSearch).catch(errToast);
    var text = {
      archive: 'Archive "' + d.name + '"? It moves to the _Archive folder and can be found under Archived.',
      restore: 'Restore "' + d.name + '" to its normal folder?',
      delete: 'Delete "' + d.name + '"? The file goes to the Drive trash, where it stays recoverable for about 30 days.'
    }[a];
    ask(text).then(function (yes) {
      if (!yes) return;
      var call = a === 'delete' ? api('deleteDocument', d.id) : api('setDocumentStatus', d.id, a === 'archive' ? 'Archived' : 'Active');
      call.then(function () { toast(a === 'delete' ? 'Deleted.' : (a === 'archive' ? 'Archived.' : 'Restored.')); afterDocChange(); }).catch(errToast);
    });
  }

  /* ---------- edit / replace / versions ---------- */
  function derr(msg) { var p = $('#d-error'); p.textContent = msg || ''; p.classList.toggle('hidden', !msg); }

  function openDoc(d) {
    sr.current = d;
    $('#d-info').textContent = d.member + ', ' + d.type + '. Saved as ' + d.storedName + '.';
    $('#d-name').value = d.name; $('#d-issue').value = d.issueDate; $('#d-expiry').value = d.expiryDate;
    $('#d-auth').value = d.authority; $('#d-tags').value = d.tags; $('#d-notes').value = d.notes;
    $('#d-remind').checked = d.reminder; $('#d-replace').value = '';
    fillMoveForm(d);
    derr('');
    $('#docModal').classList.remove('hidden');
    loadVersions();
  }

  function loadVersions() {
    var d = sr.current;
    $('#d-versions').textContent = 'Loading…';
    api('getVersions', d.id).then(function (v) {
      var html = '<div class="vrow"><b>Version ' + v.current.version + ' (current)</b>' +
        '<button class="btn small ghost" data-ver="">Download</button></div>';
      html += v.history.map(function (h) {
        return '<div class="vrow"><span>Version ' + esc(h.version) + ', replaced ' + esc(h.replaced) + '</span>' +
          '<button class="btn small ghost" data-ver="' + esc(h.id) + '">Download</button></div>';
      }).join('');
      $('#d-versions').innerHTML = html;
    }).catch(function (e) { $('#d-versions').textContent = e.message; });
  }

  function saveDoc() {
    var d = sr.current, btn = $('#d-save');
    var p = { docName: $('#d-name').value, issueDate: $('#d-issue').value, expiryDate: $('#d-expiry').value,
      authority: $('#d-auth').value, notes: $('#d-notes').value, tags: $('#d-tags').value, reminder: $('#d-remind').checked };
    btn.disabled = true; derr('');
    api('updateDocumentMeta', d.id, p).then(function () {
      $('#docModal').classList.add('hidden'); toast('Changes saved.'); runSearch(); refresh(true);
    }).catch(function (e) { derr(e.message); }).then(function () { btn.disabled = false; });
  }

  function replaceDoc() {
    var d = sr.current, file = $('#d-replace').files[0];
    if (!file) { derr('Choose the new file first.'); return; }
    var bad = checkFile(file);
    if (bad) { derr(bad); return; }
    var btn = $('#d-replaceGo');
    btn.disabled = true; btn.textContent = 'Uploading…'; derr('');
    readB64(file).then(function (b64) { return api('replaceDocument', d.id, { name: file.name, data: b64 }); })
      .then(function (r) {
        toast('Saved as version ' + r.version + '.'); $('#d-replace').value = '';
        d.version = r.version; d.storedName = r.storedName; d.format = file.name.split('.').pop().toLowerCase(); d.size = file.size;
        loadVersions(); runSearch();
      }).catch(function (e) { derr(e.message); })
      .then(function () { btn.disabled = false; btn.textContent = 'Upload new version'; });
  }

  /* ---------- change owner / category / type ---------- */
  function fillMoveTypes() {
    var cat = $('#d-cat').value;
    $('#d-type').innerHTML = (sr.types || []).filter(function (x) { return x.category === cat; }).map(function (x) { return opt(x.name); }).join('');
  }
  function toggleMoveMember() { $('#d-member-wrap').classList.toggle('hidden', $('#d-scope').value === 'Family Shared'); }
  function fillMoveForm(d) {
    $('#d-scope').value = d.scope;
    $('#d-member').innerHTML = state.members.filter(function (m) { return m.Status === 'Active' || m.Member_ID === d.memberId; })
      .map(function (m) { return '<option value="' + esc(m.Member_ID) + '">' + esc(m.Full_Name) + '</option>'; }).join('');
    if (d.memberId !== 'SHARED') $('#d-member').value = d.memberId;
    var cats = [];
    (sr.types || []).forEach(function (x) { if (cats.indexOf(x.category) < 0) cats.push(x.category); });
    $('#d-cat').innerHTML = cats.map(opt).join('');
    $('#d-cat').value = d.category;
    fillMoveTypes();
    $('#d-type').value = d.type;
    toggleMoveMember();
  }
  function moveDoc() {
    var d = sr.current, scope = $('#d-scope').value;
    var who = scope === 'Family Shared' ? 'Family shared' : $('#d-member').selectedOptions[0].text;
    derr('');
    ask('Move "' + d.name + '" to ' + who + ', ' + $('#d-type').value + '? The file is moved and renamed in Drive.').then(function (yes) {
      if (!yes) return;
      api('reclassifyDocument', d.id, { scope: scope, memberId: $('#d-member').value, category: $('#d-cat').value, type: $('#d-type').value })
        .then(function (r) {
          $('#docModal').classList.add('hidden');
          toast('Moved. Now saved as ' + r.storedName);
          runSearch(); refresh(true);
        }).catch(function (e) { derr(e.message); });
    });
  }

  /* ---------- profile photos ---------- */
  function resizeImage(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var s = Math.min(1, 256 / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.85).split(',')[1]);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('That image could not be read.')); };
      img.src = url;
    });
  }

  /* ---------- expiry tracker ---------- */
  var xp = { data: null, status: null, tab: 'expired', renewing: null };

  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function expiryText(n) { return n < 0 ? 'Expired ' + plural(Math.abs(n), 'day') + ' ago' : (n === 0 ? 'Expires today' : 'Expires in ' + plural(n, 'day')); }
  function timeLabel(t) { var p = String(t).split(':'), h = Number(p[0]); return (h % 12 || 12) + ':' + p[1] + ' ' + (h < 12 ? 'AM' : 'PM'); }

  function loadExpiry() {
    $('#x-list').innerHTML = '<div class="empty">Loading…</div>';
    Promise.all([api('getExpiryOverview'), api('getReminderStatus')]).then(function (res) {
      xp.data = res[0]; xp.status = res[1];
      renderExpiry();
      $('#x-days').value = xp.status.days.join(', ');
      $('#x-link').value = xp.status.link || '';
    }).catch(errToast);
  }

  function expiryItems() {
    var all = xp.data.items;
    if (xp.tab === 'expired') return all.filter(function (d) { return d.daysLeft < 0; });
    if (xp.tab === '30') return all.filter(function (d) { return d.daysLeft >= 0 && d.daysLeft <= 30; });
    return all.filter(function (d) { return d.daysLeft >= 0 && d.daysLeft <= 90; });
  }

  function expiryCard(d) {
    var cls = d.daysLeft < 0 ? 'bad' : (d.daysLeft <= 30 ? 'warn' : '');
    var id = esc(d.id);
    return '<article class="doc"><div class="dinfo"><h3>' + esc(d.name) + '</h3><p>' + esc(d.member) + ', ' + esc(d.type) + '</p>' +
      '<p class="muted">Expiry date ' + esc(d.expiryDate) + (d.lastReminder ? ', last reminder ' + esc(d.lastReminder) : '') + '</p>' +
      '<div>' + tag(cls, expiryText(d.daysLeft)) + (d.reminder ? '' : tag('', 'Reminders off')) + (d.sensitive ? tag('', 'Sensitive') : '') + '</div></div>' +
      '<div class="actions"><button class="btn small" data-xact="renew" data-id="' + id + '">Mark renewed</button>' +
      '<button class="btn small ghost" data-xact="share" data-id="' + id + '">Share</button>' +
      '<button class="btn small ghost" data-xact="resend" data-id="' + id + '">Resend reminder</button>' +
      '<button class="btn small ghost" data-xact="view" data-id="' + id + '">View</button>' +
      '<button class="btn small ghost" data-xact="delete" data-id="' + id + '">Delete</button></div></article>';
  }

  function renewedCard(r) {
    return '<article class="doc"><div class="dinfo"><h3>' + esc(r.name) + '</h3><p>' + esc(r.member) + (r.type ? ', ' + esc(r.type) : '') + '</p>' +
      '<p class="muted">Expiry moved from ' + esc(r.from) + ' to ' + esc(r.to) + ', recorded ' + esc(r.on) + '</p></div></article>';
  }

  function renderExpiry() {
    var c = xp.data.counts;
    var tabs = [['expired', 'Expired', c.expired], ['30', 'Next 30 days', c.d30], ['90', 'Next 90 days', c.d90], ['renewed', 'Renewed', c.renewed]];
    $('#x-tabs').innerHTML = tabs.map(function (t) {
      return '<button class="' + (xp.tab === t[0] ? 'active' : '') + '" data-tab="' + t[0] + '">' + t[1] + ' (' + t[2] + ')</button>';
    }).join('');
    var html = xp.tab === 'renewed' ? xp.data.renewals.map(renewedCard).join('') : expiryItems().map(expiryCard).join('');
    $('#x-list').innerHTML = html || '<div class="empty">' + (xp.tab === 'renewed'
      ? 'Renewals you record appear here for six months.' : 'No documents in this group.') + '</div>';

    var s = xp.status;
    $('#x-time').value = s.time;
    $('#x-status').textContent = (s.enabled
      ? 'Daily reminders are ON, sent at ' + timeLabel(s.time) + ' (' + s.timezone + '), give or take a few minutes. '
      : 'Daily reminders are OFF. Choose a time and turn them on. ') +
      'Emails go out ' + s.days.join(', ') + ' days before expiry (0 is the day itself). They go to each member’s reminder email, or to ' +
      s.admin + (s.ccAdmin ? ', with a copy to you' : '') + '. Emails left today: ' + s.quota + '.';
  }

  function skipText(k) {
    return 'Documents with an expiry date: ' + k.total + '. Reminders switched off: ' + k.reminderOff +
      '. Already reminded: ' + k.alreadySent + '. More than ' + k.firstDays + ' days away: ' + k.notYetDue + '.';
  }

  function showPlan(r) {
    var lines = r.groups.length ? r.groups.map(function (g) {
      return 'To ' + g.to + ':\n' + g.items.map(function (i) { return '  ' + i.member + ', ' + i.type + ' (' + i.name + '), ' + i.label; }).join('\n') +
        (g.notes && g.notes.length ? '\n  Note: ' + g.notes.join('; ') + '.' : '');
    }).join('\n\n') : 'Nothing is due today.\n' + skipText(r.skipped);
    $('#x-plan').textContent = lines;
  }

  /** For testing: sends the reminder again without touching the reminder history. id = '' resends everything in the window. */
  function resendNow(id) {
    $('#x-plan').textContent = 'Sending…';
    api('resendReminders', id || '').then(function (r) {
      var lines = (r.sentTo || []).map(function (x) {
        return 'Resent to ' + x.to + ': ' + x.count + ' document(s).' + (x.notes && x.notes.length ? ' Note: ' + x.notes.join('; ') + '.' : '');
      });
      if (r.errors && r.errors.length) lines.push('Problems:\n' + r.errors.join('\n'));
      $('#x-plan').textContent = lines.join('\n');
      toast(r.sent ? 'Resent. Check the inbox (and spam).' : 'Nothing was sent. Details are shown below.', !r.sent);
      loadExpiry();
    }).catch(function (e) { $('#x-plan').textContent = ''; errToast(e); });
  }

  function openRenew(d) {
    xp.renewing = d;
    $('#r-info').textContent = d.name + ' (' + d.member + '), current expiry ' + d.expiryDate + '.';
    $('#r-date').value = '';
    $('#r-error').classList.add('hidden');
    $('#renewModal').classList.remove('hidden');
    $('#r-date').focus();
  }

  function saveRenew() {
    var d = xp.renewing, btn = $('#r-save');
    var date = $('#r-date').value;
    if (!date) { var p = $('#r-error'); p.textContent = 'Enter the new expiry date.'; p.classList.remove('hidden'); return; }
    btn.disabled = true;
    api('markRenewed', d.id, date).then(function () {
      $('#renewModal').classList.add('hidden');
      toast('Renewal recorded. Reminders restart for the new date.');
      loadExpiry(); refresh(true);
    }).catch(function (e) {
      var p = $('#r-error'); p.textContent = e.message; p.classList.remove('hidden');
    }).then(function () { btn.disabled = false; });
  }

  /* ---------- one member's documents ---------- */
  var mv = { id: '', visible: false, items: [], total: 0 };

  function groupDocs(items, order) {
    var by = {};
    items.forEach(function (d) { (by[d.category] = by[d.category] || []).push(d); });
    return Object.keys(by).sort(function (a, b) {
      var ia = order.indexOf(a), ib = order.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
    }).map(function (c) {
      by[c].sort(function (a, b) {
        return a.type.localeCompare(b.type) || String(b.uploadDate).localeCompare(String(a.uploadDate)) || a.name.localeCompare(b.name);
      });
      return { category: c, items: by[c] };
    });
  }

  function docTags(d) {
    var t = '';
    if (d.expiryState === 'expired') t += tag('bad', 'Expired ' + plural(Math.abs(d.daysLeft), 'day') + ' ago');
    else if (d.expiryState === 'soon') t += tag('warn', d.daysLeft === 0 ? 'Expires today' : 'Expires in ' + plural(d.daysLeft, 'day'));
    if (d.sensitive) t += tag('', 'Sensitive');
    if (d.status === 'Archived') t += tag('', 'Archived');
    if (d.version > 1) t += tag('', 'Version ' + d.version);
    return t;
  }

  function memberDocCard(d) {
    var id = esc(d.id);
    function b(a, label) { return '<button class="btn small ghost" data-mact="' + a + '" data-id="' + id + '">' + label + '</button>'; }
    return '<article class="doc clickable" data-id="' + id + '">' +
      '<button class="star' + (d.favourite ? ' on' : '') + '" data-mact="fav" data-id="' + id + '" aria-label="' + (d.favourite ? 'Remove favourite' : 'Mark favourite') + '">' + (d.favourite ? '★' : '☆') + '</button>' +
      '<div class="dinfo"><button class="dlink" data-mact="view" data-id="' + id + '">' + esc(d.name) + '</button>' +
      '<p>' + esc(d.type) + '</p><p class="muted">Uploaded ' + esc(d.uploadDate) + (d.expiryDate ? ', expires ' + esc(d.expiryDate) : '') + ', ' +
      esc(String(d.format).toUpperCase()) + ', ' + fmtSize(d.size) + '</p><div>' + docTags(d) + '</div></div>' +
      '<div class="actions">' + b('download', 'Download') + b('share', 'Share') + b('edit', 'Edit') +
      (d.status === 'Archived' ? b('restore', 'Restore') : b('archive', 'Archive')) + b('delete', 'Delete') + '</div></article>';
  }

  function memberRecord(id) {
    if (id === 'SHARED') return { Member_ID: 'SHARED', Full_Name: 'Family shared', Relationship: 'Documents shared by the whole family', DOB: '' };
    return state.members.filter(function (x) { return x.Member_ID === id; })[0];
  }

  function openMemberDocs(id) {
    mv.id = id;
    $('#mv-arch').checked = false;
    show('member');
    loadMemberDocs();
  }

  function loadMemberDocs() {
    var m = memberRecord(mv.id);
    if (!m) { show('family'); return; }
    $('#mv-list').innerHTML = '<div class="empty">Loading…</div>';
    var types = sr.types ? Promise.resolve(sr.types) : api('getSearchOptions').then(function (t) { sr.types = t; return t; });
    Promise.all([api('searchDocuments', { memberId: mv.id, status: $('#mv-arch').checked ? 'All' : 'Active' }), types]).then(function (res) {
      mv.items = res[0].items; mv.total = res[0].total;
      renderMemberDocs(m);
    }).catch(errToast);
  }

  function renderMemberDocs(m) {
    $('#title').textContent = m.Full_Name;
    var live = mv.items.filter(function (d) { return d.status === 'Active'; });
    var soon = live.filter(function (d) { return d.expiryState === 'soon'; }).length;
    var gone = live.filter(function (d) { return d.expiryState === 'expired'; }).length;
    var photo = state.photos[m.Member_ID];
    $('#mv-head').innerHTML = '<div class="avatar big">' + (photo ? '<img alt="" src="' + photo + '">' : esc(initials(m.Full_Name))) + '</div>' +
      '<div><h2 style="margin:0">' + esc(m.Full_Name) + '</h2><p class="muted" style="margin:0">' + esc(m.Relationship) +
      (m.DOB ? ', born ' + esc(m.DOB) : '') + '</p><p style="margin:4px 0 0">' + plural(mv.total, 'document') +
      (soon ? ', ' + soon + ' expiring soon' : '') + (gone ? ', ' + gone + ' expired' : '') + '</p></div>';
    var order = [];
    (sr.types || []).forEach(function (t) { if (order.indexOf(t.category) < 0) order.push(t.category); });
    var html = groupDocs(mv.items, order).map(function (g) {
      return '<section class="catsec"><h2>' + esc(g.category) + ' <span class="count">' + g.items.length + '</span></h2>' +
        '<div class="results">' + g.items.map(memberDocCard).join('') + '</div></section>';
    }).join('');
    if (mv.total > mv.items.length) html += '<p class="muted">Showing the first ' + mv.items.length + ' documents. Use Search for the rest.</p>';
    $('#mv-list').innerHTML = html || '<div class="empty">No documents for ' + esc(m.Full_Name) + ' yet. Use “Add a document” to upload the first one.</div>';
  }

  function applyPendingMember() {
    if (up.pendingMember && up.opts) {
      if (up.pendingMember === 'SHARED') setScope('Family Shared');
      else { setScope('Personal'); $('#u-member').value = up.pendingMember; }
      up.pendingMember = '';
      updateNamePrefix();
    }
  }

  /* ---------- share / print / save as PDF ---------- */
  var sh = { d: null, r: null, blob: null, file: null, pdfBlob: null, pdfFile: null, token: 0 };

  function pdfNameFor(name) { return String(name).replace(/\.[^.]+$/, '') + '.pdf'; }
  function isImageMime(m) { return /^image\//.test(m); }
  function logShare(what) { api('logDocumentAction', sh.d.id, what).catch(function () { /* the log is best effort */ }); }

  /** Draws PDF pages onto canvases inside box, scaled to the given pixel width. Resolves with the page count. */
  function pdfToCanvases(b64, box, width, maxPages) {
    return loadScript(PDFJS + 'pdf.min.js').then(function () {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
      return window.pdfjsLib.getDocument({ data: toBytes(b64) }).promise;
    }).then(function (pdf) {
      var n = Math.min(pdf.numPages, maxPages), chain = Promise.resolve();
      function page(p) {
        chain = chain.then(function () {
          return pdf.getPage(p).then(function (pg) {
            var vp = pg.getViewport({ scale: width / pg.getViewport({ scale: 1 }).width });
            var c = document.createElement('canvas');
            c.width = vp.width; c.height = vp.height;
            box.appendChild(c);
            return pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
          });
        });
      }
      for (var p = 1; p <= n; p++) page(p);
      return chain.then(function () { return pdf.numPages; });
    });
  }

  /** Opens the share dialog for a file that is already loaded in the browser. */
  function openShare(d, r, blob) {
    var tk = ++sh.token;
    sh.d = d; sh.r = r; sh.blob = blob; sh.pdfBlob = null; sh.pdfFile = null; sh.file = null;
    try { sh.file = new File([blob], r.name, { type: r.mime }); } catch (e) { sh.file = null; }
    var img = isImageMime(r.mime), pdf = r.mime === 'application/pdf';
    var canShare = !!(sh.file && navigator.share && navigator.canShare && navigator.canShare({ files: [sh.file] }));
    $('#sh-info').textContent = d.name + ' (' + r.name + ')';
    $('#sh-warn').textContent = d.sensitive ? 'Sensitive document: share it only with people you trust.' : '';
    $('#sh-share').classList.toggle('hidden', !canShare);
    $('#sh-sharepdf').classList.toggle('hidden', !(canShare && img));
    $('#sh-pdf').classList.toggle('hidden', !(img || pdf));
    $('#sh-print').classList.toggle('hidden', !(img || pdf));
    $('#sh-sharepdf').disabled = img; $('#sh-pdf').disabled = img;
    $('#sh-note').textContent = (canShare ? '' : 'Sharing straight to apps is not available in this browser. Use Download, then share the saved file from your device. ') +
      ((img || pdf) ? '' : 'Print and Save as PDF work for PDFs and photos. For Word and Excel files, use Download.');
    $('#shareModal').classList.remove('hidden');
    if (img) {   // build the PDF copy now so the buttons respond instantly when tapped
      loadScript(JSPDF).then(function () { return makePdf([{ file: blob }], 2000, 0.85); }).then(function (buf) {
        if (sh.token !== tk) return;
        sh.pdfBlob = new Blob([buf], { type: 'application/pdf' });
        try { sh.pdfFile = new File([sh.pdfBlob], pdfNameFor(r.name), { type: 'application/pdf' }); } catch (e) { sh.pdfFile = null; }
        $('#sh-sharepdf').disabled = false; $('#sh-pdf').disabled = false;
      }).catch(function () {
        if (sh.token !== tk) return;
        $('#sh-sharepdf').classList.add('hidden'); $('#sh-pdf').classList.add('hidden');
        $('#sh-note').textContent += ' The PDF copy could not be prepared right now.';
      });
    }
  }

  function closeShare() { sh.token++; $('#shareModal').classList.add('hidden'); }

  /** Loads the file and opens the share dialog. */
  function shareDoc(d) {
    toast('Preparing…');
    fetchFile(d, 'share').then(function (r) { if (r) openShare(d, r, toBlob(r)); }).catch(errToast);
  }

  function shareFiles(file) {
    if (!file) return;
    navigator.share({ files: [file], title: sh.d.name }).then(function () { logShare('Shared via apps'); }).catch(function (e) {
      if (e && e.name === 'AbortError') return;   // the person closed the share sheet
      toast(e && e.name === 'NotAllowedError'
        ? 'This browser blocked sharing from inside the page. Use Download, then share the saved file.'
        : 'Sharing failed: ' + (e && e.message), true);
    });
  }

  function printDoc() {
    var area = $('#printArea'), r = sh.r, objUrl = '';
    area.innerHTML = '';
    function go() {
      logShare('Printed');
      function cleanup() { area.innerHTML = ''; if (objUrl) URL.revokeObjectURL(objUrl); window.removeEventListener('afterprint', cleanup); }
      window.addEventListener('afterprint', cleanup);
      try { window.print(); } catch (e) { cleanup(); toast('Printing is not available here. Use Save as PDF or Download.', true); }
    }
    if (isImageMime(r.mime)) {
      var img = new Image();
      objUrl = URL.createObjectURL(sh.blob);
      img.onload = function () { area.appendChild(img); go(); };
      img.onerror = function () { toast('Could not prepare the image for printing.', true); };
      img.src = objUrl;
    } else {
      toast('Preparing to print…');
      pdfToCanvases(r.data, area, 1100, 60).then(function (pages) {
        if (pages > 60) toast('Printing the first 60 pages only.');
        go();
      }).catch(function (e) { area.innerHTML = ''; toast('Could not prepare the PDF for printing: ' + (e.message || e), true); });
    }
  }

  /* ---------- document scanner (straighten, crop and clean a photo) ---------- */
  var sc = { src: null, quad: [], drag: -1, disp: 1, count: 0 };

  /** Solves the perspective transform that maps the four dst points onto the four src points. Returns [a..h]. */
  function solveHomography(dst, src) {
    var A = [], i, j, k;
    for (i = 0; i < 4; i++) {
      var x = dst[i][0], y = dst[i][1], u = src[i][0], v = src[i][1];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    for (i = 0; i < 8; i++) {
      var p = i, tmp;
      for (j = i + 1; j < 8; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
      tmp = A[i]; A[i] = A[p]; A[p] = tmp;
      if (Math.abs(A[i][i]) < 1e-12) throw new Error('The corners are not in a valid shape. Move them to the corners of the paper.');
      for (j = i + 1; j < 8; j++) {
        var f = A[j][i] / A[i][i];
        for (k = i; k < 9; k++) A[j][k] -= f * A[i][k];
      }
    }
    var h = new Array(8);
    for (i = 7; i >= 0; i--) {
      var s = A[i][8];
      for (j = i + 1; j < 8; j++) s -= A[i][j] * h[j];
      h[i] = s / A[i][i];
    }
    return h;
  }

  /** Cuts the quadrilateral (corners in order top-left, top-right, bottom-right, bottom-left) out of an RGBA image and straightens it. */
  function warpQuad(src, sw, sh, quad, ow, oh) {
    var H = solveHomography([[0, 0], [ow, 0], [ow, oh], [0, oh]], quad.map(function (p) { return [p.x, p.y]; }));
    var out = new Uint8ClampedArray(ow * oh * 4), x, y, c;
    for (y = 0; y < oh; y++) {
      for (x = 0; x < ow; x++) {
        var px = x + 0.5, py = y + 0.5, z = H[6] * px + H[7] * py + 1;
        var sx = (H[0] * px + H[1] * py + H[2]) / z - 0.5, sy = (H[3] * px + H[4] * py + H[5]) / z - 0.5;
        if (sx < 0) sx = 0; else if (sx > sw - 1) sx = sw - 1;
        if (sy < 0) sy = 0; else if (sy > sh - 1) sy = sh - 1;
        var x0 = sx | 0, y0 = sy | 0, x1 = x0 + 1 < sw ? x0 + 1 : x0, y1 = y0 + 1 < sh ? y0 + 1 : y0;
        var fx = sx - x0, fy = sy - y0, o = (y * ow + x) * 4;
        var i00 = (y0 * sw + x0) * 4, i10 = (y0 * sw + x1) * 4, i01 = (y1 * sw + x0) * 4, i11 = (y1 * sw + x1) * 4;
        for (c = 0; c < 3; c++) {
          out[o + c] = (src[i00 + c] * (1 - fx) + src[i10 + c] * fx) * (1 - fy) + (src[i01 + c] * (1 - fx) + src[i11 + c] * fx) * fy;
        }
        out[o + 3] = 255;
      }
    }
    return out;
  }

  function boxBlur(plane, w, h, r) {
    var W = w + 1, I = new Float64Array(W * (h + 1)), out = new Float32Array(w * h), x, y, row;
    for (y = 0; y < h; y++) {
      row = 0;
      for (x = 0; x < w; x++) { row += plane[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; }
    }
    for (y = 0; y < h; y++) {
      var y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (x = 0; x < w; x++) {
        var x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        out[y * w + x] = (I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
      }
    }
    return out;
  }

  /** Removes shadows and uneven light (paper becomes white, ink stays dark). mono = black and white, otherwise colour. */
  function cleanScan(data, w, h, mono) {
    var n = w * h, r = Math.max(8, Math.round(Math.min(w, h) / 30)), chans = mono ? 1 : 3, c, i;
    var lo = mono ? 80 : 40, hi = mono ? 230 : 240;
    for (c = 0; c < chans; c++) {
      var plane = new Float32Array(n);
      for (i = 0; i < n; i++) plane[i] = mono ? 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2] : data[i * 4 + c];
      var bg = boxBlur(plane, w, h, r);
      for (i = 0; i < n; i++) {
        var v = plane[i] / Math.max(bg[i], 1) * 235;
        v = (v - lo) / (hi - lo) * 255;
        v = v < 0 ? 0 : (v > 255 ? 255 : v);
        if (mono) { data[i * 4] = v; data[i * 4 + 1] = v; data[i * 4 + 2] = v; } else data[i * 4 + c] = v;
      }
    }
  }

  function scanToCanvas(srcCanvas, quad, look) {
    var sw = srcCanvas.width, sh = srcCanvas.height;
    function d(a, b) { return Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y)); }
    var ow = Math.round((d(quad[0], quad[1]) + d(quad[3], quad[2])) / 2), oh = Math.round((d(quad[0], quad[3]) + d(quad[1], quad[2])) / 2);
    var k = Math.min(1, 2000 / Math.max(ow, oh, 1));
    ow = Math.max(50, Math.round(ow * k)); oh = Math.max(50, Math.round(oh * k));
    var out = warpQuad(srcCanvas.getContext('2d').getImageData(0, 0, sw, sh).data, sw, sh, quad, ow, oh);
    if (look === 'clean') cleanScan(out, ow, oh, false); else if (look === 'mono') cleanScan(out, ow, oh, true);
    var c = document.createElement('canvas');
    c.width = ow; c.height = oh;
    c.getContext('2d').putImageData(new ImageData(out, ow, oh), 0, 0);
    return c;
  }

  function resetQuad() {
    var w = sc.src.width, h = sc.src.height, m = 0.06;
    sc.quad = [{ x: w * m, y: h * m }, { x: w * (1 - m), y: h * m }, { x: w * (1 - m), y: h * (1 - m) }, { x: w * m, y: h * (1 - m) }];
  }

  function layoutScan() {
    var cv = $('#sc-canvas');
    var maxW = Math.max(240, Math.min((cv.parentNode.clientWidth || 600) - 16, 700)), maxH = Math.max(240, window.innerHeight * 0.55);
    sc.disp = Math.min(maxW / sc.src.width, maxH / sc.src.height);
    cv.width = Math.round(sc.src.width * sc.disp); cv.height = Math.round(sc.src.height * sc.disp);
  }

  function drawScan() {
    var cv = $('#sc-canvas'), g = cv.getContext('2d'), q = sc.quad.map(function (p) { return { x: p.x * sc.disp, y: p.y * sc.disp }; });
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(sc.src, 0, 0, cv.width, cv.height);
    g.save();
    g.beginPath(); g.rect(0, 0, cv.width, cv.height);
    g.moveTo(q[0].x, q[0].y); q.slice(1).forEach(function (p) { g.lineTo(p.x, p.y); }); g.closePath();
    g.fillStyle = 'rgba(14,26,39,.5)'; g.fill('evenodd');
    g.restore();
    g.beginPath(); g.moveTo(q[0].x, q[0].y); q.slice(1).forEach(function (p) { g.lineTo(p.x, p.y); }); g.closePath();
    g.strokeStyle = '#f2b84b'; g.lineWidth = 2; g.stroke();
    q.forEach(function (p) {
      g.beginPath(); g.arc(p.x, p.y, 12, 0, Math.PI * 2);
      g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#0b6e6e'; g.lineWidth = 3; g.stroke();
    });
  }

  function openScan(file) {
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      var k = Math.min(1, 2400 / Math.max(img.width, img.height));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      sc.src = c; resetQuad();
      $('#sc-error').classList.add('hidden');
      $('#scanModal').classList.remove('hidden');
      layoutScan(); drawScan();
    };
    img.onerror = function () { URL.revokeObjectURL(url); toast('That photo could not be opened.', true); };
    img.src = url;
  }

  function rotateScan(dir) {
    var s = sc.src, c = document.createElement('canvas'), g;
    c.width = s.height; c.height = s.width;
    g = c.getContext('2d');
    g.translate(c.width / 2, c.height / 2); g.rotate(dir * Math.PI / 2); g.drawImage(s, -s.width / 2, -s.height / 2);
    sc.src = c; resetQuad(); layoutScan(); drawScan();
  }

  function scanError(msg) { var p = $('#sc-error'); p.textContent = msg; p.classList.remove('hidden'); }

  function addScanPage() {
    var btn = $('#sc-add'), look = $('#sc-look').value;
    $('#sc-error').classList.add('hidden');
    btn.disabled = true; btn.textContent = 'Processing…';
    setTimeout(function () {   // let the button update before the heavy work starts
      function ready() { btn.disabled = false; btn.textContent = 'Add page'; }
      try {
        scanToCanvas(sc.src, sc.quad, look).toBlob(function (blob) {
          ready();
          if (!blob) { scanError('The scanned page could not be created.'); return; }
          sc.count++;
          addFiles([new File([blob], 'Scan ' + sc.count + '.jpg', { type: 'image/jpeg' })]);
          $('#u-combine').checked = true;   // scanned pages are saved together as one PDF
          updateCombineUi();
          $('#scanModal').classList.add('hidden'); sc.src = null;
          toast('Page ' + sc.count + ' added. Tap Scan document for another page, or Upload to save.');
        }, 'image/jpeg', 0.88);
      } catch (e) { ready(); scanError(e.message || String(e)); }
    }, 40);
  }

  function scanPoint(e) {
    var cv = $('#sc-canvas'), r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (cv.width / r.width), y: (e.clientY - r.top) * (cv.height / r.height) };
  }

  /* ---------- document name starts with member, category and type ---------- */
  function namePrefix() {
    var parts = [], sel = $('#u-member').selectedOptions && $('#u-member').selectedOptions[0];
    if (getScope() === 'Family Shared') parts.push('Family shared');
    else if ($('#u-member').value && sel) parts.push(sel.getAttribute('data-name') || sel.text);
    if ($('#u-cat').value) parts.push($('#u-cat').value);
    if ($('#u-type').value) parts.push($('#u-type').value);
    return parts.join(' - ');
  }

  /** Keeps the start of the name in step with the choices, and keeps anything typed after it. A name typed from scratch is left alone. */
  function updateNamePrefix() {
    var input = $('#u-name'), next = namePrefix(), cur = input.value;
    if (up.prefix && cur.indexOf(up.prefix) === 0) cur = next + cur.slice(up.prefix.length);
    else if (!cur) cur = next;
    else { up.prefix = ''; return; }
    input.value = cur.slice(0, 200);
    up.prefix = next;
  }

  /* ---------- message after an upload ---------- */
  function showUploadDone() {
    var done = up.files.filter(function (x) { return x.status === 'done'; });
    var bad = up.files.filter(function (x) { return x.status === 'failed' || x.status === 'dup'; });
    var left = up.files.filter(function (x) { return x.status === 'ready'; }).length;
    $('#dnTitle').textContent = !done.length ? 'Nothing was saved' : (bad.length ? 'Upload finished with problems' : 'Upload complete');
    var html = done.length ? '<p><b>' + plural(done.length, 'document') + ' saved to the vault:</b></p><ul>' + done.map(function (x) {
      return '<li>' + esc(String(x.msg).replace(/^Saved as /, '')) + '</li>';
    }).join('') + '</ul>' : '';
    if (bad.length) {
      html += '<p class="error">' + plural(bad.length, 'file') + ' not saved:</p><ul>' + bad.map(function (x) {
        return '<li>' + esc(x.file ? x.file.name : x.name) + ': ' + esc(x.msg) + '</li>';
      }).join('') + '</ul>';
    }
    if (left) html += '<p class="muted">' + plural(left, 'file') + ' not uploaded because you stopped.</p>';
    html += '<p class="muted">Press OK to clear the saved files from the list.</p>';
    $('#dn-body').innerHTML = html;
    $('#doneModal').classList.remove('hidden');
    $('#dn-ok').focus();
  }

  function clearUploadFields() {
    ['#u-name', '#u-issue', '#u-expiry', '#u-auth', '#u-tags', '#u-notes'].forEach(function (s) { $(s).value = ''; });
    var t = currentType();
    $('#u-remind').checked = !!(t && t.hasExpiry);
    $('#u-combine').checked = false;
    up.prefix = ''; sc.count = 0;
    updateNamePrefix();
    uErr('');
  }

  /* ---------- settings: backups, activity log, about ---------- */
  var st = { tab: 'backup' };

  function pad2(n) { return ('0' + n).slice(-2); }

  function tableHtml(head, rows, empty) {
    if (!rows.length) return '<div class="empty">' + esc(empty) + '</div>';
    return '<table class="log"><thead><tr>' + head.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table>';
  }

  function initSettings() { showSettingsTab(st.tab); }

  function showSettingsTab(t) {
    st.tab = t;
    $$('#st-tabs button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-st') === t); });
    ['backup', 'log', 'security', 'about'].forEach(function (n) { $('#st-' + n).classList.toggle('hidden', n !== t); });
    if (t === 'backup') loadBackup(); else if (t === 'log') loadLog(); else if (t === 'security') loadSecurity(); else loadAbout();
  }

  function loadBackup() {
    api('getBackupStatus').then(renderBackup).catch(errToast);
  }

  function renderBackup(s) {
    var sel = $('#bk-hour');
    if (!sel.options.length) {
      var o = '';
      for (var h = 0; h < 24; h++) o += '<option value="' + h + '">' + timeLabel(pad2(h) + ':00') + '</option>';
      sel.innerHTML = o;
    }
    sel.value = String(s.hour);
    var last = s.history[0];
    $('#bk-status').innerHTML = 'Backups are kept in the Drive folder <b>' + esc(s.folderName || 'not set') + '</b>' +
      (s.folderUrl ? ' (<a href="' + esc(s.folderUrl) + '" target="_blank" rel="noopener">open</a>)' : '') + '. ' +
      'Document files backed up: <b>' + s.backedUp + ' of ' + s.documents + '</b>. ' +
      (s.enabled ? 'Daily backups are <b>on</b>, around ' + timeLabel(pad2(s.hour) + ':00') + ' (' + esc(s.timezone) + '). ' : 'Daily backups are <b>off</b>. ') +
      (last ? 'Last run: ' + esc(last.time) + ', ' + esc(last.type) + ', ' + esc(last.status) + '.' : 'No backup has run yet.') +
      (s.indexBackupUrl ? ' <a href="' + esc(s.indexBackupUrl) + '" target="_blank" rel="noopener">Open the latest index copy</a>.' : '');
    $('#bk-history').innerHTML = tableHtml(['When', 'Type', 'Files copied', 'Result', 'Checked', 'Notes'],
      s.history.map(function (r) { return [r.time, r.type, r.files, r.status, r.verified, r.error]; }), 'No backups yet.');
  }

  function backupSummary(r) {
    var lines = [];
    if (r.error) lines.push('Problem: ' + r.error);
    if (r.indexCopied !== undefined) lines.push(r.indexCopied ? 'The index (database) was copied.' : 'The index has not changed since the last backup, so it was not copied again.');
    if (r.copied !== undefined) lines.push(plural(r.copied, 'document file') + ' copied, ' + r.unchanged + ' already backed up' + (r.total ? ' (of ' + r.total + ').' : '.'));
    if (r.partial) lines.push('Stopped at the time limit. Run it again to continue.');
    (r.failures || []).forEach(function (f) { lines.push('Problem: ' + f); });
    return lines.join('\n');
  }

  function verifySummary(v) {
    var lines = ['Checked ' + plural(v.checked, 'backup file') + ': ' + v.ok + ' fine.'];
    if (v.indexOk === true) lines.push('The latest index copy opens correctly.');
    if (v.remaining) lines.push(v.remaining + ' more to check. Run it again to continue.');
    v.problems.forEach(function (p) { lines.push('Problem: ' + p); });
    return lines.join('\n');
  }

  function busyButton(btn, label, work) {
    btn.disabled = true;
    var old = btn.textContent;
    btn.textContent = label;
    return work().then(function () { btn.disabled = false; btn.textContent = old; }, function () { btn.disabled = false; btn.textContent = old; });
  }

  function loadLog() {
    var f = { text: $('#lg-q').value, action: $('#lg-action').value };
    $('#lg-count').textContent = 'Loading…';
    api('getActivityLog', f).then(function (r) {
      var sel = $('#lg-action'), cur = sel.value;
      sel.innerHTML = '<option value="">All actions</option>' + r.actions.map(opt).join('');
      sel.value = cur;
      $('#lg-count').textContent = r.total + (r.total === 1 ? ' entry' : ' entries') + (r.total > r.items.length ? ' (showing the newest ' + r.items.length + ')' : '');
      $('#lg-list').innerHTML = tableHtml(['When', 'Who', 'Action', 'Document', 'Person', 'Result', 'Details'],
        r.items.map(function (i) { return [i.time, i.user, i.action, i.doc, i.member, i.result, i.details]; }), 'No entries match.');
    }).catch(function (e) { $('#lg-count').textContent = ''; errToast(e); });
  }

  function loadAbout() {
    api('getSettingsInfo').then(function (i) {
      function link(u, t) { return u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(t) + '</a>' : 'not available'; }
      $('#ab-body').innerHTML =
        '<p><b>Family Digital Locker</b>, ' + esc(i.version) + '</p>' +
        '<p>Owner: ' + esc(i.owner) + '. Time zone: ' + esc(i.timezone) + '.</p>' +
        '<p>' + plural(i.documents, 'document') + ' for ' + plural(i.members, 'active family member') + '. ' + plural(i.logEntries, 'activity log entry') + '.</p>' +
        '<p>Vault folder: ' + link(i.vaultUrl, 'open in Drive') + '. Database sheet: ' + link(i.dbUrl, 'open in Sheets') + '.</p>' +
        '<p class="muted">Change the backup folder, backup time and reminder settings from their own screens. Only you can open this app.</p>';
    }).catch(errToast);
    api('getAppMode').then(function (m) { $('#ab-standalone').checked = m.standalone; }).catch(errToast);
  }

  /* ---------- reports ---------- */
  var rp = { tab: 'overview', data: null };

  function showReportTab(t) {
    rp.tab = t;
    $$('#rp-tabs button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-rp') === t); });
    ['overview', 'missing', 'export'].forEach(function (n) { $('#rp-' + n).classList.toggle('hidden', n !== t); });
    if (t === 'export') return;
    api('getReportOverview').then(function (d) { rp.data = d; renderOverview(); renderMissing(); }).catch(errToast);
  }

  function renderOverview() {
    var d = rp.data;
    var head = '<tr><th>Person</th>' + d.categories.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '<th>Total</th></tr>';
    var body = d.rows.map(function (r) {
      var tot = 0;
      var cells = d.categories.map(function (c) { var n = (d.counts[r.id] || {})[c] || 0; tot += n; return '<td>' + (n || '') + '</td>'; }).join('');
      var who = '<button class="dlink" data-open="' + esc(r.id) + '">' + esc(r.name) + '</button>' + (r.relationship ? '<div class="muted">' + esc(r.relationship) + '</div>' : '');
      return '<tr><td>' + who + '</td>' + cells + '<td><b>' + tot + '</b></td></tr>';
    }).join('');
    $('#rp-overview').innerHTML = '<div class="tablewrap"><table class="log"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>' +
      '<p class="muted">Counts are active documents (' + d.total + ' in all). Select a name to open that person’s documents.</p>';
  }

  function renderMissing() {
    var d = rp.data, people = d.rows.filter(function (r) { return r.id !== 'SHARED'; }), miss = 0;
    $('#rp-checklist').value = d.checklist.join(', ');
    if (!people.length || !d.checklist.length) {
      $('#rp-table').innerHTML = '<div class="empty">Add family members and a checklist to see who is missing what.</div>';
      $('#rp-sum').textContent = '';
      return;
    }
    var head = '<tr><th>Person</th>' + d.checklist.map(function (t) { return '<th>' + esc(t) + '</th>'; }).join('') + '</tr>';
    var body = people.map(function (r) {
      return '<tr><td>' + esc(r.name) + '</td>' + d.checklist.map(function (t) {
        var n = (d.have[r.id] || {})[t] || 0;
        if (!n) miss++;
        return '<td class="' + (n ? 'yes' : 'no') + '">' + (n ? '✓' : 'Missing') + '</td>';
      }).join('') + '</tr>';
    }).join('');
    $('#rp-table').innerHTML = '<table class="log"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
    $('#rp-sum').textContent = miss ? plural(miss, 'document') + ' missing in total.' : 'Everyone has all the listed documents.';
  }

  function buildIndexHtml(rows, dateText) {
    var people = [];
    rows.forEach(function (r) { if (people.indexOf(r.person) < 0) people.push(r.person); });
    var html = '<div class="pi"><h1>Family document index</h1><p>Printed ' + esc(dateText) +
      '. This list shows what is stored and when it expires. It contains no ID numbers.</p>';
    people.forEach(function (p) {
      html += '<section class="pi-person"><h2>' + esc(p) + '</h2><table><thead><tr><th>Category</th><th>Document</th><th>Issued</th><th>Expires</th><th>Status</th></tr></thead><tbody>';
      rows.filter(function (r) { return r.person === p; }).forEach(function (r) {
        html += '<tr><td>' + esc(r.category) + '</td><td>' + esc(r.name) + '</td><td>' + esc(r.issued) + '</td><td>' + esc(r.expires) + '</td><td>' + esc(r.status === 'Archived' ? 'Archived' : '') + '</td></tr>';
      });
      html += '</tbody></table></section>';
    });
    return html + '<p class="pi-foot">Keep this printout somewhere safe.</p></div>';
  }

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;   // stops a spreadsheet from running text as a formula
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function buildCsv(rows) {
    var cols = [['Person', 'person'], ['Category', 'category'], ['Document type', 'type'], ['Document name', 'name'], ['Issue date', 'issued'],
      ['Expiry date', 'expires'], ['Issuing authority', 'authority'], ['Uploaded', 'uploaded'], ['Status', 'status'], ['Format', 'format'],
      ['Size (bytes)', 'size'], ['Tags', 'tags'], ['Notes', 'notes']];
    var out = [cols.map(function (c) { return csvCell(c[0]); }).join(',')];
    rows.forEach(function (r) { out.push(cols.map(function (c) { return csvCell(r[c[1]]); }).join(',')); });
    return out.join('\r\n');
  }

  function printIndex() {
    api('getReportRows').then(function (rows) {
      if (!rows.length) { toast('There are no documents to list yet.', true); return; }
      var area = $('#printArea');
      area.innerHTML = buildIndexHtml(rows, new Date().toLocaleDateString());
      function cleanup() { area.innerHTML = ''; window.removeEventListener('afterprint', cleanup); }
      window.addEventListener('afterprint', cleanup);
      api('logReportAction', 'Printed index').catch(function () { /* the log is best effort */ });
      try { window.print(); } catch (e) { cleanup(); toast('Printing is not available here. Use the spreadsheet download instead.', true); }
    }).catch(errToast);
  }

  function downloadCsv() {
    api('getReportRows').then(function (rows) {
      saveBlob(new Blob(['\ufeff' + buildCsv(rows)], { type: 'text/csv;charset=utf-8' }), 'family-documents-' + new Date().toISOString().slice(0, 10) + '.csv');
      api('logReportAction', 'Exported CSV').catch(function () { /* the log is best effort */ });
      toast('Spreadsheet downloaded.');
    }).catch(errToast);
  }

  /* ---------- security: screen lock and settings ---------- */
  var lk = { minutes: 10, timer: 0, hiddenAt: 0 };

  function armLock() {
    clearTimeout(lk.timer);
    if (lk.minutes > 0 && session.token) lk.timer = setTimeout(lockScreen, lk.minutes * 60000);
  }

  function setAutoLock(m) { lk.minutes = Number(m) || 0; armLock(); }

  /** Hides the app and clears opened documents from memory. Uploads that are running are not interrupted. */
  function lockScreen() {
    clearTimeout(lk.timer);
    if (up.busy) { armLock(); return; }
    ['viewModal', 'docModal', 'shareModal', 'scanModal', 'renewModal', 'memberModal', 'confirmModal', 'doneModal'].forEach(function (id) { $('#' + id).classList.add('hidden'); });
    closePreview();
    sh.token++; sh.blob = null; sh.file = null; sh.pdfBlob = null; sh.pdfFile = null; sh.r = null;
    view.blob = null; view.r = null; sc.src = null;
    $('#printArea').innerHTML = '';
    endSession('Locked. Sign in again to continue.');
  }

  function unlockScreen() {
    $('#lockScreen').classList.add('hidden');
    armLock();
    refresh(true);
  }

  function loadSecurity() {
    api('getSecuritySettings').then(function (s) {
      $('#sec-lock').value = String(s.autoLockMinutes);
      $('#sec-users').innerHTML = tableHtml(['Email', 'Role'], s.users.map(function (u) { return [u.email, u.role]; }), 'No users listed.');
    }).catch(errToast);
  }

  /* ---------- wiring ---------- */
  $$('.nav button').forEach(function (b) { b.addEventListener('click', function () { show(b.getAttribute('data-view')); }); });
  $$('[data-go]').forEach(function (b) { b.addEventListener('click', function () { show(b.getAttribute('data-go')); }); });
  $('#addMember').addEventListener('click', function () { openMember(null); });
  $('#mCancel').addEventListener('click', closeMember);
  $('#mSave').addEventListener('click', saveMember);
  $('#showInactive').addEventListener('change', function (e) { state.showInactive = e.target.checked; renderMembers(); });
  $('#f-short').addEventListener('input', function () { state.shortTouched = true; });
  $('#f-name').addEventListener('input', function (e) {
    if (state.shortTouched) return;
    $('#f-short').value = e.target.value.trim().split(/\s+/)[0].replace(/[^A-Za-z0-9]/g, '');
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMember(); });

  $('#members').addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-act]');
    if (!btn) {
      var card = e.target.closest('.member');
      if (card) openMemberDocs(card.getAttribute('data-id'));
      return;
    }
    var id = btn.getAttribute('data-id');
    if (btn.getAttribute('data-act') === 'docs') { openMemberDocs(id); return; }
    var m = state.members.filter(function (x) { return x.Member_ID === id; })[0];
    if (!m) return;
    if (btn.getAttribute('data-act') === 'photo') { state.photoFor = id; $('#photoInput').click(); return; }
    if (btn.getAttribute('data-act') === 'edit') { openMember(m); return; }
    var next = m.Status === 'Active' ? 'Inactive' : 'Active';
    ask(next === 'Inactive'
      ? 'Deactivate ' + m.Full_Name + '? Their documents and folders stay safe in Drive.'
      : 'Activate ' + m.Full_Name + ' again?').then(function (yes) {
      if (!yes) return;
      api('setMemberStatus', id, next).then(function () { toast('Updated.'); return refresh(); })
        .catch(function (err) { toast(err.message, true); });
    });
  });

  $('#u-cat').addEventListener('change', fillTypes);
  $('#u-type').addEventListener('change', onTypeChange);
  $$('input[name=scope]').forEach(function (r) { r.addEventListener('change', function () { setScope(getScope()); updateNamePrefix(); }); });
  $('#u-files').addEventListener('change', function (e) { addFiles(e.target.files); e.target.value = ''; });
  $('#u-go').addEventListener('click', startUpload);
  $('#u-cancel').addEventListener('click', function () { up.stop = true; $('#u-cancel').textContent = 'Stopping…'; });
  $('#u-reset').addEventListener('click', resetUpload);
  var drop = $('#u-drop');
  ['dragenter', 'dragover'].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { if (!up.busy) addFiles(e.dataTransfer.files); });
  $('#u-list').addEventListener('change', function (e) {
    var i = e.target.getAttribute('data-part');
    if (i !== null && up.files[i]) up.files[i].part = e.target.value;
  });
  $('#u-list').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b || up.busy) return;
    if (b.hasAttribute('data-up') || b.hasAttribute('data-down')) {
      var goUp = b.hasAttribute('data-up');
      var i = Number(b.getAttribute(goUp ? 'data-up' : 'data-down')), j = goUp ? i - 1 : i + 1;
      if (j >= 0 && j < up.files.length) { var tmp = up.files[i]; up.files[i] = up.files[j]; up.files[j] = tmp; }
    }
    else if (b.hasAttribute('data-rm')) { up.files.splice(Number(b.getAttribute('data-rm')), 1); }
    else if (b.hasAttribute('data-dup')) {
      var x = up.files[Number(b.getAttribute('data-dup'))];
      x.allowDup = true; x.status = 'ready'; x.msg = 'Will upload even though it is a duplicate.';
    }
    renderFiles();
  });

  $('#s-go').addEventListener('click', runSearch);
  $('#s-q').addEventListener('keydown', function (e) { if (e.key === 'Enter') runSearch(); });
  $('#s-cat').addEventListener('change', function () { fillSearchTypes(); runSearch(); });
  ['#s-member', '#s-type', '#s-exp', '#s-status', '#s-fav', '#s-from', '#s-to'].forEach(function (s) {
    $(s).addEventListener('change', runSearch);
  });
  $('#s-results').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-act]');
    if (!b) return;
    var d = sr.items.filter(function (x) { return x.id === b.getAttribute('data-id'); })[0];
    if (d) docAction(b.getAttribute('data-act'), d);
  });
  $('#vClose').addEventListener('click', closePreview);
  $('#vDownload').addEventListener('click', function () { if (view.blob) saveBlob(view.blob, view.name); });
  $('#d-cancel').addEventListener('click', function () { $('#docModal').classList.add('hidden'); });
  $('#d-save').addEventListener('click', saveDoc);
  $('#d-delete').addEventListener('click', function () { if (sr.current) docAction('delete', sr.current); });
  $('#d-replaceGo').addEventListener('click', replaceDoc);
  $('#d-cat').addEventListener('change', fillMoveTypes);
  $('#d-scope').addEventListener('change', toggleMoveMember);
  $('#d-move').addEventListener('click', moveDoc);
  $('#d-versions').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-ver]');
    if (!b) return;
    fetchFile(sr.current, 'download', b.getAttribute('data-ver')).then(function (r) {
      if (r) saveBlob(toBlob(r), r.name);
    }).catch(errToast);
  });
  $('#photoInput').addEventListener('change', function (e) {
    var file = e.target.files[0], id = state.photoFor;
    e.target.value = '';
    if (!file || !id) return;
    toast('Saving photo…');
    resizeImage(file).then(function (b64) { return api('setMemberPhoto', id, b64); })
      .then(function () { toast('Photo saved.'); return refresh(true); }).catch(errToast);
  });

  $('#x-tabs').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-tab]');
    if (!b) return;
    xp.tab = b.getAttribute('data-tab');
    renderExpiry();
  });
  $('#x-list').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-xact]');
    if (!b) return;
    var d = xp.data.items.filter(function (x) { return x.id === b.getAttribute('data-id'); })[0];
    if (!d) return;
    var xa = b.getAttribute('data-xact');
    if (xa === 'view') openFile(d, 'view'); else if (xa === 'share') shareDoc(d); else if (xa === 'resend') resendNow(d.id); else if (xa === 'delete') docAction('delete', d); else openRenew(d);
  });
  $('#x-saveLink').addEventListener('click', function () {
    api('saveAppLink', $('#x-link').value).then(function () { toast('Email link saved.'); loadExpiry(); }).catch(errToast);
  });
  $('#x-saveDays').addEventListener('click', function () {
    api('saveReminderSchedule', $('#x-days').value).then(function () { toast('Reminder schedule saved.'); loadExpiry(); }).catch(errToast);
  });
  $('#x-defDays').addEventListener('click', function () { $('#x-days').value = xp.status.defaultDays.join(', '); });
  $('#r-cancel').addEventListener('click', function () { $('#renewModal').classList.add('hidden'); });
  $('#r-save').addEventListener('click', saveRenew);
  $('#x-on').addEventListener('click', function () {
    var t = $('#x-time').value;
    if (!t) { toast('Choose a time first.', true); return; }
    api('enableDailyReminders', t).then(function () { toast('Daily reminders are on at ' + timeLabel(t) + '.'); loadExpiry(); }).catch(errToast);
  });
  $('#x-off').addEventListener('click', function () {
    ask('Turn off the daily reminder emails?').then(function (yes) {
      if (yes) api('disableDailyReminders').then(function () { toast('Daily reminders are off.'); loadExpiry(); }).catch(errToast);
    });
  });
  $('#x-resend').addEventListener('click', function () {
    ask('Resend the reminder emails for every document inside the reminder window? This is for testing and does not change reminder history.')
      .then(function (yes) { if (yes) resendNow(''); });
  });
  $('#x-preview').addEventListener('click', function () {
    $('#x-plan').textContent = 'Checking…';
    api('previewReminders').then(showPlan).catch(errToast);
  });
  $('#x-send').addEventListener('click', function () {
    ask('Send any reminder emails that are due right now?').then(function (yes) {
      if (!yes) return;
      api('sendRemindersNow').then(function (r) {
        if (r.sent) toast(r.sent + (r.sent === 1 ? ' email sent' : ' emails sent') + ' for ' + r.documents + ' document(s).');
        else if (r.recipients) toast('Reminders were due but could not be sent. Details are shown below.', true);
        else toast('Nothing was due, so no email was sent.');
        var lines = [];
        (r.sentTo || []).forEach(function (x) {
          lines.push('Sent to ' + x.to + ': ' + x.count + ' document(s).' + (x.notes && x.notes.length ? ' Note: ' + x.notes.join('; ') + '.' : ''));
        });
        if (r.errors && r.errors.length) lines.push('Problems:\n' + r.errors.join('\n'));
        if (!r.sent && !r.recipients) lines.push('Nothing was due.\n' + skipText(r.skipped));
        $('#x-plan').textContent = lines.join('\n');
        loadExpiry();
      }).catch(errToast);
    });
  });

  $('#st-tabs').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-st]');
    if (b) showSettingsTab(b.getAttribute('data-st'));
  });
  $('#bk-run').addEventListener('click', function () {
    $('#bk-result').textContent = 'Working. This can take a few minutes when there are many files.';
    busyButton(this, 'Backing up…', function () {
      return api('runBackupNow').then(function (r) {
        $('#bk-result').textContent = backupSummary(r);
        toast(r.status === 'OK' ? 'Backup finished.' : 'Backup finished with a note. Details are shown below.', r.status === 'Failed');
        loadBackup();
      }).catch(function (e) { $('#bk-result').textContent = e.message; errToast(e); });
    });
  });
  $('#bk-verify').addEventListener('click', function () {
    $('#bk-result').textContent = 'Checking the backup files…';
    busyButton(this, 'Checking…', function () {
      return api('verifyBackupsNow').then(function (v) {
        $('#bk-result').textContent = verifySummary(v);
        toast(v.problems.length ? 'Some backups need attention.' : 'Backups look fine.', v.problems.length > 0);
        loadBackup();
      }).catch(function (e) { $('#bk-result').textContent = e.message; errToast(e); });
    });
  });
  $('#bk-on').addEventListener('click', function () {
    api('enableDailyBackups', $('#bk-hour').value).then(function () { toast('Daily backups are on.'); loadBackup(); }).catch(errToast);
  });
  $('#bk-off').addEventListener('click', function () {
    ask('Turn off the daily backups?').then(function (yes) {
      if (yes) api('disableDailyBackups').then(function () { toast('Daily backups are off.'); loadBackup(); }).catch(errToast);
    });
  });
  $('#bk-savefolder').addEventListener('click', function () {
    var v = $('#bk-folder').value;
    ask(v ? 'Use this folder for backups? Everything is copied there again. Older backups stay where they are.'
          : 'Go back to the default backup folder? Everything is copied there again. Older backups stay where they are.').then(function (yes) {
      if (!yes) return;
      api('saveBackupFolder', v).then(function () { $('#bk-folder').value = ''; toast('Backup folder saved.'); loadBackup(); }).catch(errToast);
    });
  });
  $('#lg-go').addEventListener('click', loadLog);
  $('#lg-q').addEventListener('keydown', function (e) { if (e.key === 'Enter') loadLog(); });
  $('#lg-action').addEventListener('change', loadLog);
  $('#sh-email').addEventListener('click', function () {
    var d = sh.d;
    ask('Email "' + d.name + '" to ' + (state.user || 'you') + '?' + (d.sensitive ? ' This is a sensitive document.' : '')).then(function (yes) {
      if (!yes) return;
      api('emailDocument', d.id, true).then(function (r) { toast('Sent to ' + r.to + '. Check your inbox.'); }).catch(errToast);
    });
  });
  $('#rp-tabs').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-rp]');
    if (b) showReportTab(b.getAttribute('data-rp'));
  });
  $('#rp-overview').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-open]');
    if (b) openMemberDocs(b.getAttribute('data-open'));
  });
  $('#rp-save').addEventListener('click', function () {
    api('saveChecklist', $('#rp-checklist').value).then(function (d) { rp.data = d; renderOverview(); renderMissing(); toast('Checklist saved.'); }).catch(errToast);
  });
  $('#rp-print').addEventListener('click', printIndex);
  $('#rp-csv').addEventListener('click', downloadCsv);
  $('#sec-save').addEventListener('click', function () {
    api('saveSecuritySettings', { autoLockMinutes: Number($('#sec-lock').value), confirmSensitive: true })
      .then(function (s) { setAutoLock(s.autoLockMinutes); toast('Security settings saved.'); }).catch(errToast);
  });
  $('#ab-save').addEventListener('click', function () {
    api('saveAppMode', $('#ab-standalone').checked).then(function (m) {
      toast(m.standalone ? 'Saved. Add the shortcut to your home screen again to get the full-screen version.' : 'Saved. Add the shortcut again to go back to the normal version.');
    }).catch(errToast);
  });
  $('#sec-revoke').addEventListener('click', function () {
    ask('Sign out the installed app on every phone and computer? They will need to sign in with Google again.').then(function (yes) {
      if (yes) api('revokeAllSessions').then(function () { toast('The installed app was signed out everywhere.'); }).catch(errToast);
    });
  });
  $('#lock-now').addEventListener('click', lockScreen);
  $('#lk-unlock').addEventListener('click', unlockScreen);
  ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach(function (n) { document.addEventListener(n, armLock, { passive: true }); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { lk.hiddenAt = Date.now(); return; }
    if (lk.minutes > 0 && lk.hiddenAt && Date.now() - lk.hiddenAt > lk.minutes * 60000) lockScreen(); else armLock();
  });
  $('#vShare').addEventListener('click', function () { if (view.blob) openShare(view.doc, view.r, view.blob); });
  $('#sh-close').addEventListener('click', closeShare);
  $('#sh-share').addEventListener('click', function () { shareFiles(sh.file); });
  $('#sh-sharepdf').addEventListener('click', function () { shareFiles(sh.pdfFile); });
  $('#sh-print').addEventListener('click', printDoc);
  $('#sh-dl').addEventListener('click', function () { saveBlob(sh.blob, sh.r.name); logShare('Downloaded'); });
  $('#sh-pdf').addEventListener('click', function () {
    if (sh.r.mime === 'application/pdf') saveBlob(sh.blob, sh.r.name);
    else if (sh.pdfBlob) saveBlob(sh.pdfBlob, pdfNameFor(sh.r.name));
    else return;
    logShare('Saved as PDF');
  });
  $('#recent').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-ract]');
    if (!b) return;
    var d = (state.recent || []).filter(function (x) { return x.id === b.getAttribute('data-id'); })[0];
    if (!d) return;
    if (b.getAttribute('data-ract') === 'share') shareDoc(d); else openFile(d, 'view');
  });
  $('#mv-back').addEventListener('click', function () { show('family'); });
  $('#u-scan').addEventListener('click', function () { if (!up.busy) $('#u-scanin').click(); });
  $('#u-scanin').addEventListener('change', function (e) { var f = e.target.files[0]; e.target.value = ''; if (f) openScan(f); });
  $('#u-native').addEventListener('change', function (e) { addFiles(e.target.files); e.target.value = ''; });
  $('#u-member').addEventListener('change', updateNamePrefix);
  $('#sc-rotl').addEventListener('click', function () { rotateScan(-1); });
  $('#sc-rotr').addEventListener('click', function () { rotateScan(1); });
  $('#sc-add').addEventListener('click', addScanPage);
  $('#sc-cancel').addEventListener('click', function () { $('#scanModal').classList.add('hidden'); sc.src = null; });
  window.addEventListener('resize', function () { if (sc.src && !$('#scanModal').classList.contains('hidden')) { layoutScan(); drawScan(); } });
  (function () {
    var cv = $('#sc-canvas');
    cv.addEventListener('pointerdown', function (e) {
      var p = scanPoint(e), best = -1, bd = 40;
      sc.quad.forEach(function (q, i) {
        var dx = q.x * sc.disp - p.x, dy = q.y * sc.disp - p.y, dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < bd) { bd = dist; best = i; }
      });
      if (best >= 0) { sc.drag = best; cv.setPointerCapture(e.pointerId); e.preventDefault(); }
    });
    cv.addEventListener('pointermove', function (e) {
      if (sc.drag < 0) return;
      var p = scanPoint(e);
      sc.quad[sc.drag] = { x: Math.min(sc.src.width, Math.max(0, p.x / sc.disp)), y: Math.min(sc.src.height, Math.max(0, p.y / sc.disp)) };
      drawScan();
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { cv.addEventListener(n, function () { sc.drag = -1; }); });
  })();
  $('#dn-ok').addEventListener('click', function () {
    $('#doneModal').classList.add('hidden');
    up.files = up.files.filter(function (x) { return x.status !== 'done'; });
    if (!up.files.length) clearUploadFields();
    renderFiles();
  });
  $('#mv-add').addEventListener('click', function () { up.pendingMember = mv.id; show('upload'); });
  $('#mv-arch').addEventListener('change', loadMemberDocs);
  $('#mv-list').addEventListener('click', function (e) {
    var card = e.target.closest('.doc');
    if (!card) return;
    var d = mv.items.filter(function (x) { return x.id === card.getAttribute('data-id'); })[0];
    if (!d) return;
    var btn = e.target.closest('button[data-mact]');
    var act = btn ? btn.getAttribute('data-mact') : 'view';
    if (act === 'view' || act === 'download') openFile(d, act);
    else if (act === 'share') shareDoc(d);
    else if (act === 'edit') openDoc(d);
    else if (act === 'archive' || act === 'restore' || act === 'delete') docAction(act, d);
    else if (act === 'fav') api('setFavourite', d.id, !d.favourite).then(loadMemberDocs).catch(errToast);
  });

  /* ---------- installed web app: Google sign-in, session, install and offline shell ---------- */
  var CFG = window.APP_CONFIG || {};
  var session = { token: '' };
  try { session.token = sessionStorage.getItem('fl.session') || ''; } catch (e) { /* storage is blocked */ }
  var pendingDoc = new URLSearchParams(location.search).get('doc') || '';
  var deferredInstall = null;

  function configMissing() {
    return !CFG.apiUrl || /PASTE_/.test(CFG.apiUrl) || !CFG.googleClientId || /PASTE_/.test(CFG.googleClientId);
  }

  function setSession(t) {
    session.token = t || '';
    try { if (t) sessionStorage.setItem('fl.session', t); else sessionStorage.removeItem('fl.session'); } catch (e) { /* storage is blocked */ }
  }

  function loginError(msg) {
    var p = $('#login-error');
    p.textContent = msg || '';
    p.classList.toggle('hidden', !msg);
  }

  /** Sends one request to the Apps Script API. text/plain keeps it a "simple" request, so no CORS pre-flight is needed. */
  function post(body) {
    return fetch(CFG.apiUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow' })
      .then(function (r) { return r.json(); })
      .catch(function () { throw new Error(navigator.onLine ? 'Could not reach the server. Try again.' : 'You are offline. Connect to the internet and try again.'); })
      .then(function (r) {
        if (r.session) setSession(r.session);
        if (!r.ok) {
          if (r.code === 'AUTH') endSession('Your session ended. Sign in again.');
          throw new Error(r.error || 'The request failed.');
        }
        return r.data;
      });
  }

  function renderGoogleButton(tries) {
    tries = tries || 0;
    if (!(window.google && google.accounts && google.accounts.id)) {
      if (tries > 60) { loginError('Google sign-in could not load. Check your internet connection and reload.'); return; }
      setTimeout(function () { renderGoogleButton(tries + 1); }, 250);
      return;
    }
    google.accounts.id.initialize({ client_id: CFG.googleClientId, callback: onCredential, auto_select: false, cancel_on_tap_outside: true });
    var holder = $('#g-signin');
    holder.innerHTML = '';
    google.accounts.id.renderButton(holder, { theme: 'outline', size: 'large', text: 'signin_with', shape: 'rectangular', width: 280 });
  }

  function onCredential(resp) {
    loginError('');
    $('#login-msg').textContent = 'Signing in…';
    post({ fn: 'login', args: [resp.credential] }).then(function () {
      $('#loginScreen').classList.add('hidden');
      bootApp();
    }).catch(function (e) {
      $('#login-msg').textContent = 'Sign in with your Google account to open your documents.';
      loginError(e.message);
    });
  }

  /** Forgets the session, wipes everything opened from memory and the screen, and shows the sign-in page. */
  function endSession(msg) {
    setSession('');
    clearTimeout(lk.timer);
    ['viewModal', 'docModal', 'shareModal', 'scanModal', 'renewModal', 'memberModal', 'confirmModal', 'doneModal'].forEach(function (id) { $('#' + id).classList.add('hidden'); });
    closePreview();
    sh.token++; sh.blob = null; sh.file = null; sh.pdfBlob = null; sh.pdfFile = null; sh.r = null;
    view.blob = null; view.r = null; sc.src = null;
    $('#printArea').innerHTML = '';
    ['#members', '#mv-list', '#mv-head', '#s-results', '#recent', '#x-list', '#rp-overview', '#rp-table', '#bk-history', '#lg-list', '#ab-body',
      '#sec-users', '#d-versions', '#u-list'].forEach(function (s) { $(s).innerHTML = ''; });
    up.files = [];
    state.members = []; state.photos = {}; state.counts = {}; state.recent = []; state.user = '';
    $('#user').textContent = '';
    $('#loginScreen').classList.remove('hidden');
    $('#login-msg').textContent = msg || 'Sign in with your Google account to open your documents.';
    loginError('');
    renderGoogleButton();
  }

  function bootApp() {
    if (configMissing()) {
      $('#loginScreen').classList.remove('hidden');
      loginError('Setup needed: put your web app address and Google client ID in config.js (see the README).');
      return;
    }
    if (!session.token) { $('#loginScreen').classList.remove('hidden'); renderGoogleButton(); return; }
    $('#loginScreen').classList.add('hidden');
    refresh(false).then(function () {
      if (!session.token || !/^DOC-\d{4,}$/.test(pendingDoc)) return;   // keep the link if the session had ended
      var id = pendingDoc;
      pendingDoc = '';
      try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
      api('getDocumentInfo', id).then(function (d) { openFile(d, 'view'); }).catch(errToast);
    });
  }

  $('#signout-now').addEventListener('click', function () { endSession('Signed out.'); });
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; $('#install-btn').classList.remove('hidden'); });
  $('#install-btn').addEventListener('click', function () {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    deferredInstall = null;
    $('#install-btn').classList.add('hidden');
  });
  window.addEventListener('appinstalled', function () { $('#install-btn').classList.add('hidden'); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () { /* the app still works without it */ });

  bootApp();
})();
