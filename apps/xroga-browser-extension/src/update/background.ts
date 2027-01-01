// Background schedule of updates: a check shortly after start and then every few hours.
import { checkForUpdate } from './check';
import { watchForNewBuild } from './self-reload';
import { CHECK_EVERY_MINUTES } from './updater';

const ALARM = 'xroga-update-check';

chrome.alarms?.create(ALARM, { delayInMinutes: 1, periodInMinutes: CHECK_EVERY_MINUTES });
chrome.alarms?.onAlarm.addListener(alarm => {
  if (alarm.name === ALARM) void checkForUpdate();
});

watchForNewBuild();
