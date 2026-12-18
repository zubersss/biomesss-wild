import http from 'node:http';
import fs from 'node:fs';
http.createServer((req,res)=>{
 if(!['/','/index.html'].includes(req.url.split('?')[0])){res.writeHead(404);res.end();return}
 res.writeHead(200,{'cache-control':'no-store','content-type':'text/html; charset=utf-8'});
 fs.createReadStream('dist/index.html').pipe(res);
}).listen(8139,'127.0.0.1');
