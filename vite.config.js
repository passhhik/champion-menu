import {readFileSync,writeFileSync,readdirSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
function offline(){
  return {name:'offline',apply:'build',writeBundle({dir}){
    const files=readdirSync(dir,{recursive:true}).filter(p=>!p.startsWith('.')&&p!=='sw.js'&&statSync(join(dir,p)).isFile()).sort();
    const source=readFileSync('offline.js','utf8');
    const hash=createHash('sha256').update(source);
    for(const p of files)hash.update(p).update(readFileSync(join(dir,p)));
    writeFileSync(join(dir,'sw.js'), 'const version='+JSON.stringify(hash.digest('hex').slice(0,16))+
      ',files='+JSON.stringify(files)+';\n'+source);
  }};
}
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({plugins: [react(),offline()], base:'./', build: {outDir: 'docs', emptyOutDir:true, rolldownOptions: {input: {index:'index.html',archive:'archive.html'}}}});
