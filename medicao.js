/* Medição de visitas (Vercel Web Analytics). Sem cookie. A URL vai sem query string e sem fragmento. */
(function () {
  try {
    window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
    window.va('beforeSend', function (ev) {
      try { ev.url = String(ev.url).split('?')[0].split('#')[0]; } catch (_e) {}
      return ev;
    });
    var s = document.createElement('script');
    s.defer = true;
    s.src = '/_vercel/insights/script.js';
    document.head.appendChild(s);
  } catch (_e) {}
})();
