import {build} from 'esbuild';
import {packFocus} from './wave-pack.mjs'
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
await mkdir('dist',{recursive:true});
// Chrome 141 understands the older enum form of swizzle and throws on
// Three's explicit 'rgba'. Omitting that identity value works on both APIs.
const identityView={name:'default-texture-view',setup(b){
  b.onLoad({filter:/waterpack_v1\.gz$/},async ({path})=>{
    const [wave,focus]=await Promise.all([readFile(path),readFile('assets/wave-focus.gz')])
    return {contents:packFocus(wave,focus),loader:'binary'}
  })
  b.onLoad({filter:/three\.webgpu\.js$/},async ({path})=>({
    contents:(await readFile(path,'utf8')).replaceAll("this.swizzle = 'rgba';",'')
  }))
}}
const bundle=await build({plugins:[identityView],entryPoints:['src/main.js'],bundle:true,loader:{'.gz':'binary'},format:'iife',target:'es2022',minify:true,write:false,legalComments:'inline'});
const html=await readFile('index.html','utf8');
const css=await readFile('src/game.css','utf8');
await writeFile('dist/index.html',html.replace('/* WILD */',()=>css).replace('// WILD',()=>bundle.outputFiles[0].text.replaceAll('</script','<\\/script')));
await writeFile('dist/.nojekyll','');
await copyFile('node_modules/three/LICENSE','dist/three-license.txt');
console.log('Built self-contained phone game');
