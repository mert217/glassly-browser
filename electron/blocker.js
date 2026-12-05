// Temel reklam / izleyici engelleyici: alt kaynak isteklerini host listesine göre iptal eder.
const HOSTS = new Set([
  'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'googletagservices.com',
  'googletagmanager.com', 'google-analytics.com', 'adservice.google.com', 'connect.facebook.net',
  'scorecardresearch.com', 'quantserve.com', 'hotjar.com', 'taboola.com', 'outbrain.com',
  'adnxs.com', 'criteo.com', 'criteo.net', 'rubiconproject.com', 'pubmatic.com', 'openx.net',
  'amazon-adsystem.com', 'adsrvr.org', 'moatads.com', 'mixpanel.com', 'fullstory.com',
  'mouseflow.com', 'clarity.ms', 'bat.bing.com', 'ads.twitter.com', 'analytics.twitter.com',
  'ads.linkedin.com', 'px.ads.linkedin.com', 'snap.licdn.com', 'adform.net', 'smartadserver.com',
  'casalemedia.com', '2mdn.net', 'advertising.com', 'zedo.com', 'media.net', 'adsafeprotected.com',
  'serving-sys.com', 'bluekai.com', 'krxd.net', 'demdex.net', 'everesttech.net', 'agkn.com',
  'teads.tv', 'revcontent.com', 'mgid.com', 'popads.net', 'propellerads.com', 'exoclick.com'
]);

const state = { enabled: true, count: 0, onBlock: () => {} };

function isBlocked(url) {
  try {
    const parts = new URL(url).hostname.split('.');
    for (let i = 0; i < parts.length - 1; i++) {
      if (HOSTS.has(parts.slice(i).join('.'))) return true;
    }
  } catch {}
  return false;
}

function install(ses) {
  ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, cb) => {
    if (state.enabled && details.resourceType !== 'mainFrame' && isBlocked(details.url)) {
      state.count++;
      state.onBlock();
      return cb({ cancel: true });
    }
    cb({});
  });
}

module.exports = { install, state };
