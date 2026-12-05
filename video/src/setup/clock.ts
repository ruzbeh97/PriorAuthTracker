/**
 * The clock the prototype reads while it is being filmed.
 *
 * The prototype asks the system for the time in many places: today's date, "24 minutes ago",
 * how far the agent has got through a portal session. A video has to show the same thing every
 * time a frame is rendered, so the prototype's files are given this clock instead (see
 * loaders/video-clock-loader.cjs). The walkthrough sets it once per frame.
 *
 * Only the prototype sees it. Remotion and Studio keep the real clock.
 */

const RealDate = Date;

/**
 * The moment the walkthrough opens on. A weekday morning that fits the dates written into the
 * prototype's sample requests (visit notes from late October to mid November).
 */
export const OPENING_TIME = new RealDate(2026, 10, 13, 10, 42, 0).getTime();

let now = OPENING_TIME;

/** Moves the prototype's clock. Called once per frame, before the frame is drawn. */
export function setVideoClock(time: number) {
  now = time;
}

export function videoClock(): number {
  return now;
}

/** An ISO timestamp, the form the prototype's own actions carry. */
export function videoClockIso(time: number = now): string {
  return new RealDate(time).toISOString();
}

type DateArguments = ConstructorParameters<DateConstructor>;

function VideoDateConstructor(...args: unknown[]): Date | string {
  // `Date()` without `new` returns a string, as the real one does.
  if (!new.target) return new RealDate(now).toString();
  return args.length === 0
    ? new RealDate(now)
    : new RealDate(...(args as DateArguments));
}

// Dates made here are ordinary dates, so `instanceof Date` holds in both directions.
VideoDateConstructor.prototype = RealDate.prototype;
VideoDateConstructor.now = () => now;
VideoDateConstructor.parse = RealDate.parse;
VideoDateConstructor.UTC = RealDate.UTC;

export const VideoDate = VideoDateConstructor as unknown as DateConstructor;
