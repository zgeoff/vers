import { startOnlineExample } from '../start-online-example';

const example = await startOnlineExample();

try {
  await example.runStep({ kind: 'fight', activityID: 'map-fight', nodeID: '0_0' });

  console.log('Played and paid one fight.');
} finally {
  await example.close();
}
