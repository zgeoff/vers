import { basename, dirname, resolve } from 'node:path';
import { readRulesSource } from '../read-rules';
import { runCommand } from './run-command';

export async function writeHermesProgram(path: string, fixturePath: string, engine: string) {
  const directory = resolve(dirname(path), engine);

  const source = await readRulesSource(path);

  const hash = new Bun.CryptoHasher('sha256').update(source).digest('hex');

  if (basename(path) !== `${hash}.js`) {
    throw new Error('Rules bytes differ from their hash');
  }

  const compiler = resolve(import.meta.dir, '../../../../node_modules/.bin/tsc');

  await runCommand([
    compiler,
    '--ignoreConfig',
    '--allowJs',
    '--noCheck',
    '--target',
    'es2015',
    '--module',
    'commonjs',
    '--outDir',
    directory,
    path,
    fixturePath,
  ]);

  const lowered = await Bun.file(resolve(directory, basename(path))).text();
  const fixtures = await Bun.file(resolve(directory, basename(fixturePath))).text();

  const output = resolve(directory, `${hash}.replay.js`);

  const script = `
if(!Object.hasOwn)Object.hasOwn=function(object,key){return Object.prototype.hasOwnProperty.call(object,key)};
function TextEncoder(){}
TextEncoder.prototype.encode=function(text){
 var encoded=encodeURIComponent(text);
 var bytes=[];
 for(var index=0;index<encoded.length;index++){
 if(encoded[index]==='%'){bytes.push(parseInt(encoded.slice(index+1,index+3),16));index+=2;}
 else bytes.push(encoded.charCodeAt(index));
 }
 return new Uint8Array(bytes);
};
var rules=(function(exports){${lowered}\nreturn exports;})({});
var fixtures=(function(exports){${fixtures}\nreturn exports;})({});
print(JSON.stringify(fixtures.runFixtures(rules)));
`;

  await Bun.write(output, script);

  return output;
}
