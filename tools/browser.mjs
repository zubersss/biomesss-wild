import {chromium} from 'playwright'
export function launch(gl){
 const adapter=gl?['--enable-unsafe-swiftshader']:['--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader','--use-angle=swiftshader','--disable-vulkan-surface']
 return chromium.launch({executablePath:process.env.CHROME,args:adapter})
}
