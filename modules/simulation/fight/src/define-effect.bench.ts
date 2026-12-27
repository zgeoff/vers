import { defineBench } from '@zgeoff/rig/bench';
import { runLimit } from './test-utils/run-limit';

export default defineBench({
  name: 'fight calls',
  budget: '7s',
  run: () => {
    runLimit('calls');
  },
});
