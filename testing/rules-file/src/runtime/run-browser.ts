import { chromium, firefox, webkit } from '@playwright/test';

export async function runBrowser(
  engine: 'chromium' | 'firefox' | 'webkit',
  source: string,
  fixtures: string,
) {
  const browsers = { chromium, firefox, webkit };
  const binary = engine === 'chromium' ? process.env['RULES_CHROME'] : undefined;
  const options = binary === undefined ? {} : { executablePath: binary };

  const browser = await browsers[engine].launch(options);

  try {
    const page = await browser.newPage();

    await page.route('**/*', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Rules</title>' }),
    );

    await page.goto('https://rules.invalid/');

    const workerSource = `onmessage=async event=>{
 try{
 const load=source=>import(URL.createObjectURL(new Blob([source],{type:'text/javascript'})));
 const rules=await load(event.data.source);
 const fixtures=await load(event.data.fixtures);
 postMessage({result:JSON.stringify(fixtures.runFixtures(rules))});
 }catch(error){postMessage({error:String(error)+' '+error.stack});}
 };`;

    return await page.evaluate<string>(`new Promise((resolve,reject)=>{
 const worker=new Worker(URL.createObjectURL(new Blob([${JSON.stringify(workerSource)}],{type:'text/javascript'})));
 const deadline=setTimeout(()=>{worker.terminate();reject(new Error("Rules worker timed out"));},120000);
 worker.onmessage=event=>{clearTimeout(deadline);event.data.error?reject(new Error(event.data.error)):resolve(event.data.result);};
 worker.onerror=event=>reject(new Error('Worker failed '+event.message));
 worker.postMessage(${JSON.stringify({ source, fixtures })});
 })`);
  } finally {
    await browser.close();
  }
}
