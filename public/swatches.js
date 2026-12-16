// Principled BSDF inputs from the public material swatches. CC BY 4.0.
// Values describe the source library, not the game renderer. See docs/blender.md.
export const swatches = [
  {"name":"01 · 列车朱红","roughness":0.19,"metalness":0.243,"coat":0.78,"nodes":5,"note":"叠加清漆反光，细颗粒控制亮斑的宽度。","shot":"blender19"},
  {"name":"02 · 红棕木椅","roughness":0.306,"metalness":0.0,"coat":0.27,"nodes":11,"note":"木纹沿着座板方向延展，清漆保留较宽的反射。","shot":"carriage"},
  {"name":"03 · 茶色车窗","roughness":0.087,"metalness":0.41,"coat":0.26,"nodes":10,"note":"按观察角度调节透光与反射，玻璃边缘比正面更亮。","shot":"blender01"},
  {"name":"04 · 黄铜扶杆","roughness":0.196,"metalness":0.593,"coat":0.455,"nodes":2,"note":"黄铜的高光偏暖，扶杆和车内五金共用这个色调。","shot":"carriage"},
  {"name":"05 · 防滑地胶","roughness":0.33,"metalness":0.04,"coat":0.055,"nodes":7,"note":"细小凹点和不同方向的颗粒打散地面的高光。","shot":"carriage"},
  {"name":"06 · 陶土砖","roughness":0.598,"metalness":0.0,"coat":0.0,"nodes":9,"note":"砖面由大尺度色差、小尺度凹凸两层构成。","shot":"moonPhoto"},
  {"name":"07 · 浅色外墙","roughness":0.598,"metalness":0.0,"coat":0.0,"nodes":8,"note":"对照浅石材在日照和背光下的色差。","shot":"blackwall"},
  {"name":"08 · 蓝灰幕墙","roughness":0.14,"metalness":0.5,"coat":0.29,"nodes":2,"note":"大块蓝灰反光之间用窗框控制开间。","shot":"blackwall"},
  {"name":"09 · 钢构件","roughness":0.196,"metalness":0.86,"coat":0.455,"nodes":2,"note":"钢材的反射对周围景观和太阳位置很敏感。","shot":"blender03"},
  {"name":"10 · 站棚木梁","roughness":0.42,"metalness":0.0,"coat":0.0,"nodes":9,"note":"沿梁长方向拉伸纹理，让木柱和挑梁有不同的木纹朝向。","shot":"station"},
  {"name":"11 · 湖面微澜","roughness":0.14,"metalness":0.35,"coat":0.39,"nodes":6,"note":"不同方向的波纹扰动湖面反射。水的折射率为 1.333。","shot":"evening"},
  {"name":"12 · 驳岸石材","roughness":0.598,"metalness":0.0,"coat":0.0,"nodes":9,"note":"石材底色与微小凹凸分开控制，靠水处会更深。","shot":"quay"},
  {"name":"13 · 镀铬收边","roughness":0.196,"metalness":0.86,"coat":0.455,"nodes":2,"note":"用在细小的金属收边上，保留细窄的亮线。","shot":"blender19"},
  {"name":"14 · 胡桃木","roughness":0.405,"metalness":0.0,"coat":0.157,"nodes":9,"note":"木纹的明暗和高低起伏用不同尺度的噪声生成。","shot":"quay"},
  {"name":"15 · 浅红面砖","roughness":0.598,"metalness":0.0,"coat":0.0,"nodes":9,"note":"面砖的粉红反射比陶土砖更浅，背光时仍有色差。","shot":"blender07"},
]
