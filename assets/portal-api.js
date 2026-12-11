/**
 * Shared public API & formatting helpers for Rungta University Event Hub.
 * All public data is loaded from the backend SQLite API (/api/public/catalog).
 */
(function (global) {
  'use strict';

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  let catalogPromise = null;
  async function getCatalog(forceRefresh) {
    if (!catalogPromise || forceRefresh) {
      catalogPromise = fetch('/api/public/catalog', { cache: 'no-store' })
        .then(function (res) {
          if (!res.ok) throw new Error('Failed to load campus events catalog');
          return res.json();
        });
    }
    return catalogPromise;
  }

  function formatDateTimeIST(isoStr) {
    if (!isoStr) return '—';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    return {
      date: new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      }).format(d),
      time: new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true
      }).format(d)
    };
  }

  global.RungtaPortalAPI = {
    escapeHtml: escapeHtml,
    getCatalog: getCatalog,
    formatDateTimeIST: formatDateTimeIST
  };
})(window);
