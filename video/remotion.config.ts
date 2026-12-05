/**
 * Note: When using the Node.JS APIs, the config file
 * doesn't apply. Instead, pass options directly to the APIs.
 *
 * All configuration options: https://remotion.dev/docs/config
 */

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { Config } from "@remotion/cli/config";

// The Remotion CLI runs from this folder, so the prototype is one level up.
const videoRoot = process.cwd();
const repoRoot = path.resolve(videoRoot, "..");
const fromVideo = createRequire(path.join(videoRoot, "package.json"));

// Same choice the prototype's vite.config.ts makes: the sibling checkout of the chart
// package when it exists, and the git submodule otherwise.
const siblingChart = path.resolve(
  repoRoot,
  "../Multi-Panel Visit Note/packages/patient-chart",
);
const vendorChart = path.resolve(
  repoRoot,
  "vendor/multi-panel-visit-note/packages/patient-chart",
);
const patientChart = fs.existsSync(siblingChart) ? siblingChart : vendorChart;

Config.setRspack(true);
Config.setOverwriteOutput(true);
Config.setDefaultPremountInSeconds(2);

// The interface is mostly small text, so frames are captured without loss and the
// encode is kept close to the source.
Config.setVideoImageFormat("png");
Config.setCrf(16);

// The prototype's CSS transitions and animations are stepped one frame after the
// other (see src/setup/animations.ts), which needs every frame rendered in order in one tab.
Config.setConcurrency(1);

Config.overrideBundlerConfig((current) => {
  const rules = (current.module?.rules ?? []).filter(
    (rule) =>
      rule &&
      rule !== "..." &&
      !(rule as { test?: RegExp }).test?.toString().includes(".css"),
  );

  return {
    ...current,
    resolve: {
      ...current.resolve,
      alias: {
        ...(current.resolve?.alias as Record<string, string>),
        // The prototype's files resolve packages from the repo root. React must still be
        // the single copy Remotion renders with.
        "react-dom": path.dirname(fromVideo.resolve("react-dom/package.json")),
        "@visit-note/patient-chart": path.join(patientChart, "src/index.ts"),
        "@prototype": path.join(repoRoot, "src"),
      },
    },
    module: {
      ...current.module,
      rules: [
        ...rules,
        // The prototype reads the video's clock, so every frame shows the same time on
        // every render. See src/setup/clock.ts.
        {
          test: /\.[jt]sx?$/,
          include: [path.join(repoRoot, "src"), patientChart],
          exclude: /node_modules/,
          enforce: "pre",
          use: [path.join(videoRoot, "loaders/video-clock-loader.cjs")],
        },
        // Tailwind v4, at the version the prototype builds with.
        {
          test: /\.css$/i,
          use: [
            fromVideo.resolve("style-loader"),
            {
              loader: fromVideo.resolve("css-loader"),
              options: { modules: { auto: true, namedExport: false } },
            },
            fromVideo.resolve("@tailwindcss/webpack"),
          ],
          type: "javascript/auto",
        },
      ],
    },
  } as typeof current;
});
