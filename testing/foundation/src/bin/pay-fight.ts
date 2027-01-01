import { startOnlineExample } from '../start-online-example';

const [activityID = 'map-fight'] = process.argv.slice(2);

const example = await startOnlineExample();

try {
  await example.runStep({ kind: 'fight', activityID, nodeID: '0_0' });

  console.log(`Played and paid one fight of ${activityID}.`);
} finally {
  await example.close();
}
