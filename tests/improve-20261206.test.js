const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp}=require('./helpers/app-harness.js');

/* #697: a timer that ended while the phone was on another app is recorded when the app comes back to the screen. */
test('returning to the screen records a timer that ended in the background exactly once',()=>{
  const a=createApp(undefined,{hidden:true});
  a.run('focusStartPause()');
  assert.equal(a.run('focusRunning'),true);
  a.clock.now+=25*60*1000+500; // time passes while hidden; no timer callback runs
  a.fire('visibilitychange');
  assert.equal(a.run('focusHistory().length'),0,'still hidden: nothing is recorded yet');
  a.context.document.hidden=false;
  a.fire('visibilitychange');
  assert.equal(a.run('focusHistory().length'),1,'visible again: the finished timer is recorded');
  assert.equal(a.run('focusRunning'),false);
  a.fire('visibilitychange');
  assert.equal(a.run('focusHistory().length'),1,'a second visibilitychange does not record it again');
});
