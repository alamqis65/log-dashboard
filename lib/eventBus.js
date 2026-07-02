const { EventEmitter } = require('events');

// A Next.js server process keeps this module cached as a singleton across
// requests (as long as it's the same process), which is exactly what we need
// to fan a single ingested log out to every open dashboard connection.
const globalForBus = globalThis;

if (!globalForBus.__logDashboardBus) {
  globalForBus.__logDashboardBus = new EventEmitter();
  globalForBus.__logDashboardBus.setMaxListeners(100);
}

module.exports = globalForBus.__logDashboardBus;
