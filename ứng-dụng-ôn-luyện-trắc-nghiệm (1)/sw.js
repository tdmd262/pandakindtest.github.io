const CACHE_NAME = 'quizmaster-cache-v2';
const urlsToCache = [
  '/',
  '/index.html',
  '/icon.svg',
  '/manifest.json',
  '/index.tsx', // Cache the main script
];

// Install event: open cache and add app shell files
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('Opened cache and caching app shell');
        return cache.addAll(urlsToCache);
      })
      .catch(error => {
        console.error('Failed to cache app shell:', error);
      })
  );
});

// Fetch event: serve from cache first, then network
self.addEventListener('fetch', event => {
  // We only want to handle GET requests
  if (event.request.method !== 'GET') {
    return;
  }
  
  event.respondWith(
    caches.match(event.request)
      .then(cachedResponse => {
        // If the resource is in the cache, return it
        if (cachedResponse) {
          return cachedResponse;
        }
        
        // If it's not in the cache, fetch it from the network
        return fetch(event.request).then(networkResponse => {
            // OPTIONAL: You could cache dynamic requests here if needed,
            // but for a stable app shell, it's often better to be explicit.
            return networkResponse;
        }).catch(error => {
            console.log('Fetch failed; returning offline fallback if available.', error);
            // Here you could return a generic offline fallback page
            // For example: return caches.match('/offline.html');
        });
      })
  );
});


// Activate event: clean up old caches
self.addEventListener('activate', event => {
  const cacheWhitelist = [CACHE_NAME];
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheWhitelist.indexOf(cacheName) === -1) {
            console.log('Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
});
