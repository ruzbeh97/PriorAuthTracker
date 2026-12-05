/**
 * Gives the prototype's files the video's clock in place of the system clock.
 *
 * It adds one import to the front of each prototype file as it is bundled for the video. The
 * files on disk are not changed, and nothing outside the prototype is affected. The import
 * stays on the first line, so line numbers in error messages still match the source.
 */

const path = require("node:path");

const clock = JSON.stringify(path.resolve(__dirname, "../src/setup/clock.ts"));

module.exports = function videoClockLoader(source) {
  if (!/\bDate\b/.test(source)) return source;
  return `import { VideoDate as Date } from ${clock}; ${source}`;
};
