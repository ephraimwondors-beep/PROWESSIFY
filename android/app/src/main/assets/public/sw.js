/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "registerSW.js",
    "revision": "1872c500de691dce40960bb85481de07"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "590182e0a5654a1c2a46eea52c43dc13"
  }, {
    "url": "pwa-512x512.png",
    "revision": "e917f5b0071d225f6c668689d6175652"
  }, {
    "url": "pwa-192x192.png",
    "revision": "f28861c4c1ef033032ded0c88e5a3d82"
  }, {
    "url": "index.html",
    "revision": "55bad87b0344eea1b83c048717889ffa"
  }, {
    "url": "icon.svg",
    "revision": "c2421b753d08d20bab76c6268985c135"
  }, {
    "url": "favicon.ico",
    "revision": "49466896a1f2b162c995161daec8ffcc"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "fec83af3cf2c90a93c23234b6a074b56"
  }, {
    "url": "assets/web-CMDMZuoM.js",
    "revision": null
  }, {
    "url": "assets/index-DCkR4py2.css",
    "revision": null
  }, {
    "url": "assets/index-BtAnJywH.js",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "fec83af3cf2c90a93c23234b6a074b56"
  }, {
    "url": "favicon.ico",
    "revision": "49466896a1f2b162c995161daec8ffcc"
  }, {
    "url": "icon.svg",
    "revision": "c2421b753d08d20bab76c6268985c135"
  }, {
    "url": "pwa-192x192.png",
    "revision": "f28861c4c1ef033032ded0c88e5a3d82"
  }, {
    "url": "pwa-512x512.png",
    "revision": "e917f5b0071d225f6c668689d6175652"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "590182e0a5654a1c2a46eea52c43dc13"
  }, {
    "url": "manifest.webmanifest",
    "revision": "618b7b15d64cc52937513bdf0cea2e44"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//]
  }));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-static-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 20,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
