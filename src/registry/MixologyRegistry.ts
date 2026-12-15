import { classics } from './classics';
import type {
  CocktailRule,
  CocktailSpec,
  Garnish,
  GlassPattern,
  GlassPatternSpec,
  Glassware,
  IceSpec,
  Ingredient,
  IngredientCategory,
  Preset
} from './types';

const ingredient = (item: Ingredient): Ingredient => Object.freeze(item);

export class MixologyRegistry {
  readonly ingredients = new Map<string, Ingredient>();
  readonly glassware = new Map<string, Glassware>();
  readonly glassPatterns = new Map<GlassPattern, GlassPatternSpec>();
  readonly iceTypes = new Map<string, IceSpec>();
  readonly garnishes = new Map<string, Garnish>();
  readonly cocktails: CocktailSpec[] = [];
  readonly presets = new Map<string, Preset>();
  readonly rules: CocktailRule[] = [];

  constructor() {
    this.registerDefaults();
  }

  registerIngredient(item: Ingredient): this { this.ingredients.set(item.id, ingredient(item)); return this; }
  registerGlassware(item: Glassware): this { this.glassware.set(item.id, Object.freeze(item)); return this; }
  registerGlassPattern(item: GlassPatternSpec): this { this.glassPatterns.set(item.id, Object.freeze(item)); return this; }
  registerIceType(item: IceSpec): this { this.iceTypes.set(item.id, Object.freeze(item)); return this; }
  registerGarnish(item: Garnish): this { this.garnishes.set(item.id, Object.freeze(item)); return this; }
  registerCocktail(item: CocktailSpec): this { this.cocktails.push(Object.freeze(item)); return this; }
  registerPreset(item: Preset): this { this.presets.set(item.id, Object.freeze(item)); return this; }
  registerRule(item: CocktailRule): this { this.rules.push(Object.freeze(item)); this.rules.sort((a, b) => b.priority - a.priority); return this; }

  getIngredient(id: string): Ingredient | undefined { return this.ingredients.get(id); }
  getIngredientsByCategory(category: IngredientCategory): Ingredient[] { return [...this.ingredients.values()].filter((item) => item.category === category); }
  getGlassware(id: string): Glassware { return this.glassware.get(id) ?? this.glassware.get('rocks')!; }
  getAllGlassware(): Glassware[] { return [...this.glassware.values()]; }
  getGlassPattern(id: GlassPattern): GlassPatternSpec { return this.glassPatterns.get(id) ?? this.glassPatterns.get('smooth')!; }
  getAllGlassPatterns(): GlassPatternSpec[] { return [...this.glassPatterns.values()]; }
  getAllIceTypes(): IceSpec[] { return [...this.iceTypes.values()]; }
  getAllGarnishes(): Garnish[] { return [...this.garnishes.values()]; }
  getAllPresets(): Preset[] { return [...this.presets.values()]; }

  private registerDefaults(): void {
    this.registerGlassware({
      id: 'rocks',
      name: '古典杯',
      icon: '🥃',
      subtitle: '厚底宽口 · 威士忌与老冰主场',
      outerPoints: [[0, 0], [1.12, 0], [1.16, .34], [1.26, 2.25], [1.19, 2.25], [1.08, .38], [0, .38]],
      liquidBottomY: .4,
      liquidMaxHeight: 1.7,
      bottomRadius: 1.05,
      topRadius: 1.17,
      rimY: 2.25,
      rimRadius: 1.22
    });
    this.registerGlassware({
      id: 'highball',
      name: '高球杯',
      icon: '🥛',
      subtitle: '修长直身 · 渐层与气泡舞台',
      outerPoints: [[0, 0], [.92, 0], [.95, .28], [1.05, 3.2], [1.0, 3.2], [.89, .32], [0, .32]],
      liquidBottomY: .34,
      liquidMaxHeight: 2.65,
      bottomRadius: .87,
      topRadius: .98,
      rimY: 3.2,
      rimRadius: 1.02
    });
    this.registerGlassware({
      id: 'martini',
      name: '马天尼杯',
      icon: '🍸',
      subtitle: '高脚锥形 · 香气凝聚与精致感',
      outerPoints: [[0, 0], [.95, 0], [.95, .08], [.12, .18], [.09, 1.55], [.22, 1.72], [1.52, 3.15], [1.46, 3.15], [.16, 1.78], [0, 1.78]],
      liquidBottomY: 1.8,
      liquidMaxHeight: 1.22,
      bottomRadius: .18,
      topRadius: 1.38,
      rimY: 3.15,
      rimRadius: 1.49
    });

    for (const pattern of [
      { id: 'smooth', name: '澄澈素面', desc: '通透无饰，直看酒液本色' },
      { id: 'vertical-ribs', name: '竖棱光纹', desc: '纵向折射条纹，复古爵士感' },
      { id: 'diamond-cut', name: '钻石切面', desc: '威士忌水晶雕花，光影星芒' },
      { id: 'hammered', name: '手工锤目', desc: '日式手工水波纹理，温润质感' },
      { id: 'frosted-mist', name: '冰霜雾面', desc: '柔和漫反射，自带冰镇雾感' }
    ] satisfies GlassPatternSpec[]) this.registerGlassPattern(pattern);

    for (const item of [
      { id: 'none', name: '无冰', icon: '○', dilution: 1, desc: '纯饮原味 · 零稀释' },
      { id: 'cubes', name: '冰块', icon: '◈', dilution: .88, desc: '多颗标准冰块 · 均衡快冷' },
      { id: 'block', name: '方冰', icon: '■', dilution: .93, desc: '整块贴杯雕冰 · 沉稳慢融' },
      { id: 'sphere', name: '冰球', icon: '●', dilution: .92, desc: '满杯手工老冰球 · 锁香长冷' },
      { id: 'crushed', name: '碎冰', icon: '⁙', dilution: .82, desc: '满杯细腻碎冰 · 瞬间冰爽' }
    ] satisfies IceSpec[]) this.registerIceType(item);

    for (const item of [
      { id: 'lime', name: '青柠角', icon: '◒', color: '#a3e635', desc: '柑橘清新前调' },
      { id: 'orange-peel', name: '橙皮卷', icon: '◠', color: '#fb923c', desc: '精油芳香挂沿' },
      { id: 'blood-orange', name: '血橙干片', icon: '◉', color: '#ea580c', desc: '焦糖琥珀果片' },
      { id: 'mint', name: '薄荷叶', icon: '✦', color: '#34d399', desc: '轻拍清凉草本' },
      { id: 'rosemary', name: '迷迭香', icon: '↟', color: '#15803d', desc: '松木草本烟熏香' },
      { id: 'cherry', name: '红樱桃', icon: '●', color: '#ef4444', desc: '复古酒签红樱桃' },
      { id: 'olive-pick', name: '橄榄双签', icon: '◎', color: '#84cc16', desc: '干马天尼经典咸鲜' },
      { id: 'cinnamon', name: '肉桂棒', icon: '∥', color: '#b45309', desc: '炙烤香料暖韵' },
      { id: 'edible-flower', name: '食用干花', icon: '❀', color: '#c084fc', desc: '浮面轻盈花瓣' },
      { id: 'umbrella', name: '小雨伞', icon: '△', color: '#f59e0b', desc: '热带海岛纸伞' },
      { id: 'rim-salt', name: '盐霜杯沿', icon: '⋆', color: '#f8fafc', desc: '海盐晶粒挂边' },
      { id: 'rim-sugar', name: '糖霜杯沿', icon: '✧', color: '#fde68a', desc: '细糖晶体挂边' }
    ] satisfies Garnish[]) this.registerGarnish(item);

    const rows: [string, string, IngredientCategory, number, string, number, number,
      boolean, string, Ingredient['flavor'], Ingredient['measure']?, number?, number?][] = [
      ['gin', '金酒 Gin', 'spirits', 40, '#d9f3ff', .34, .94, false, '杜松子与草本清香', [8.5, .5, .5, 6.5, 0]],
      ['white-rum', '白朗姆 White Rum', 'spirits', 40, '#f8fafc', .3, .94, false, '甘蔗清甜与纯净感', [8, .2, 2.5, .5, 0]],
      ['dark-rum', '黑朗姆 Dark Rum', 'spirits', 40, '#9a3412', .78, .96, false, '焦糖橡木深邃香气', [8.5, .2, 3.5, 2.5, 0]],
      ['whiskey', '威士忌 Whiskey', 'spirits', 43, '#d97706', .72, .95, false, '烟熏木桶与谷物醇香', [9, .2, 1.5, 4.5, 0]],
      ['tequila', '龙舌兰 Tequila', 'spirits', 40, '#fef08a', .38, .95, false, '龙舌兰植物辛辣感', [8.5, 1, 1, 3.5, 0]],
      ['vodka', '伏特加 Vodka', 'spirits', 40, '#ffffff', .25, .93, false, '极致纯净烈酒基底', [8.5, 0, .2, .2, 0]],
      ['brandy', '白兰地 Brandy', 'spirits', 38, '#b45309', .7, .96, false, '熟果与橡木香气', [8, .2, 3, 3.8, 0]],
      ['mezcal', '梅斯卡尔 Mezcal', 'spirits', 42, '#c4b5fd', .5, .95, false, '龙舌兰烟熏与泥土感', [9, .8, .8, 6.8, 0]],
      ['pisco', '皮斯科 Pisco', 'spirits', 40, '#fff7ed', .28, .94, false, '葡萄蒸馏的花果香', [8, 1, 2.5, 1.2, 0]],
      ['campari', '金巴利苦酒', 'liqueurs', 25, '#cc132b', .8, 1.06, false, '红橙、草药与绵长苦韵', [5, 1, 5, 9, 0]],
      ['sweet-vermouth', '甜味美思', 'liqueurs', 16, '#8d341c', .7, 1.02, false, '葡萄干与草本甜香', [3, 1.5, 6, 5, 0]],
      ['dry-vermouth', '干味美思', 'liqueurs', 18, '#fff5cd', .3, .99, false, '白葡萄与干草清香', [3.5, 2, 1, 5, 0]],
      ['blue-curacao', '蓝柑橘力娇酒', 'liqueurs', 20, '#0284c7', .85, 1.08, false, '宝石深蓝与甜橙', [4, 1.5, 7.5, 1.5, 0]],
      ['grenadine', '红石榴糖浆', 'liqueurs', 0, '#dc2626', .92, 1.25, false, '浓稠深红，极易沉底', [0, 1.5, 9.5, .2, 0]],
      ['cointreau', '君度橙酒', 'liqueurs', 40, '#fffbeb', .35, 1.04, false, '晶莹香橙利口酒', [7.5, 1.5, 6.5, 1.5, 0]],
      ['kahlua', '咖啡力娇酒', 'liqueurs', 20, '#27130a', .95, 1.15, false, '烘焙咖啡与可可', [4, .5, 7.5, 6, 0]],
      ['mint-liqueur', '薄荷利口酒', 'liqueurs', 24, '#10b981', .82, 1.09, false, '翡翠绿与清凉薄荷', [4.5, .2, 7, 5.5, 0]],
      ['amaretto', '杏仁利口酒', 'liqueurs', 28, '#b45309', .8, 1.1, false, '杏仁糖与核果香', [5, .3, 7.8, 1.8, 0]],
      ['elderflower', '接骨木花利口酒', 'liqueurs', 20, '#fef3c7', .5, 1.06, false, '白花与梨的清甜', [4, 1, 7, 2.5, 0]],
      ['simple-syrup', '简易糖浆', 'liqueurs', 0, '#f1f5f9', .35, 1.2, false, '纯正甜味平衡剂', [0, 0, 9.5, 0, 0]],
      ['honey', '蜂蜜水', 'liqueurs', 0, '#fbbf24', .55, 1.18, false, '花蜜与温暖甜感', [0, .3, 8.5, 2, 0]],
      ['lime-juice', '新鲜青柠汁', 'mixers', 0, '#bef264', .68, 1.02, false, '灵魂酸度，唤醒味蕾', [0, 9.5, 1, 1, 0]],
      ['lemon-juice', '新鲜柠檬汁', 'mixers', 0, '#fde047', .7, 1.03, false, '明亮尖锐的酸香', [0, 9.2, 1.2, .5, 0]],
      ['orange-juice', '鲜榨橙汁', 'mixers', 0, '#fb923c', .92, 1.05, false, '阳光亮橙与果肉甜酸', [0, 4.5, 6.5, .5, 0]],
      ['cranberry', '蔓越莓汁', 'mixers', 0, '#be123c', .85, 1.04, false, '宝石红浆果微涩酸甜', [0, 5.5, 5, 2, 0]],
      ['pineapple', '菠萝汁', 'mixers', 0, '#facc15', .9, 1.06, false, '热带果肉与明快甜香', [0, 3.8, 7.8, .4, 0]],
      ['grapefruit', '西柚汁', 'mixers', 0, '#fb7185', .74, 1.03, false, '清苦的葡萄柚酸香', [0, 7.5, 2.8, 3.6, 0]],
      ['tomato', '番茄汁', 'mixers', 0, '#ef4444', .84, 1.04, false, '鲜味与温和酸度', [0, 3.5, 1.5, 2.5, 0]],
      ['tonic', '冰镇汤力水', 'mixers', 0, '#e0f2fe', .32, 1.01, true, '奎宁微苦与细腻气泡', [0, 1.5, 3, 5, 8.5]],
      ['cola', '冰可乐', 'mixers', 0, '#3b180c', .92, 1.03, true, '焦糖气泡与绵密泡沫', [0, 1.5, 7.5, 1.5, 8.5]],
      ['soda', '气泡苏打水', 'mixers', 0, '#f0f9ff', .25, 1, true, '零糖清爽强气泡感', [0, .5, 0, .5, 9.5]],
      ['ginger-beer', '姜汁啤酒', 'mixers', 0, '#f59e0b', .5, 1.02, true, '辛辣姜香与气泡', [0, 2.5, 5, 4.8, 8]],
      ['coffee', '浓缩咖啡', 'oddities', 0, '#3f1d0b', .95, 1.03, false, '高浓度烘焙苦香', [0, .3, 1.8, 8.5, 0]],
      ['matcha', '抹茶液', 'oddities', 0, '#65a30d', .85, 1.02, false, '鲜绿茶香与回甘', [0, .5, 2.2, 8.2, 0]],
      ['chili-oil', '辣椒油', 'oddities', 0, '#f97316', .78, .91, false, '辛辣油脂彩蛋', [0, 1, .5, 6, 0]],
      ['wasabi', '山葵汁', 'oddities', 0, '#84cc16', .5, 1, false, '直冲鼻腔的辛香', [0, 2, .2, 9, 0]],
      ['egg-white', '蛋清', 'dairy', 0, '#f8fafc', .32, 1.01, false, '绵密泡沫与丝滑口感', [0, 1.5, 1, 1, 0], 'ml', 9, 6],
      ['cream', '淡奶油', 'dairy', 0, '#fff7ed', .72, 1.03, false, '奶油厚度与甜香', [0, .4, 5.8, 1, 0], 'ml', 8, 8],
      ['bitters-angostura', '安高天娜苦精', 'bitters', 44, '#7f1d1d', .9, 1.05, false, '一滴改变全局的香料苦精', [3, .2, 4, 9.2, 0], 'dash'],
      ['cachaca','卡莎萨','spirits',40,'#fff7cb',.3,.95,false,'甘蔗与青草清香',[8,.5,2,2,0]],
      ['cacao','白可可利口酒','liqueurs',22,'#fff5cb',.4,1.08,false,'可可豆与香草',[4,0,8,2,0]],
      ['maraschino','黑樱桃利口酒','liqueurs',32,'#ffeedb',.4,1.04,false,'樱桃与果核香',[6,.5,6,2,0]],
      ['violette','紫罗兰利口酒','liqueurs',20,'#6040a1',.7,1.09,false,'清甜紫罗兰花香',[4,0,7,3,0]],
      ['lillet','利莱白','liqueurs',17,'#ffd775',.5,1.02,false,'白葡萄与柑橘',[3,2,5,4,0]],
      ['orgeat','杏仁糖浆','mixers',0,'#ffeacc',.72,1.2,false,'杏仁与橙花',[0,0,9,1,0]],
      ['raspberry','覆盆子糖浆','mixers',0,'#bf1647',.8,1.17,false,'酸甜红莓',[0,3,8,1,0]],
      ['ginger','鲜姜汁','mixers',0,'#ffce52',.76,1.02,false,'生姜辛香',[0,2,1,6,0]],
      ['absinthe','苦艾酒','bitters',60,'#96be53',.6,.91,false,'茴香与草本点缀',[10,0,2,9,0],'dash'],
      ['peychaud','裴乔苦精','bitters',35,'#932332',.84,1.01,false,'茴香与樱桃香料',[6,1,3,8,0],'dash'],
      ['hot-sauce','辣椒仔辣酱','oddities',0,'#d44724',.82,1.03,false,'酸辣发酵椒香',[0,5,0,6,0],'dash'],
      ['worcester','伍斯特酱','oddities',0,'#542a19',.9,1.04,false,'发酵咸香',[0,4,2,5,0],'dash'],
      ['bitters-orange', '橙味苦精', 'bitters', 28, '#ea580c', .75, 1.04, false, '柑橘皮与香料苦韵', [2, .5, 3.5, 7.5, 0], 'dash']
    ];
    for (const [id, name, category, abv, color, opacity, density, sparkle, desc, flavor, measure, foam, cloudiness] of rows) {
      this.registerIngredient({ id, name, category, abv, color, opacity, density, sparkle, desc, flavor, measure, foam, cloudiness });
    }
    this.registerCocktails();
    this.registerPresets();
    classics.forEach((preset) => this.registerPreset(preset));
    this.registerRules();
  }

  private registerCocktails(): void {
    const cocktails: [string, string, [number, number, number, number, number], string][] = [
      ['mojito', '莫吉托', [4.2, 4.8, 4.5, 4.2, 6.5], '薄荷与青柠交织的夏日海风，清爽直击天灵盖。'],
      ['long-island', '长岛冰茶', [8.2, 3.8, 4.5, 2, 4.5], '茶色伪装下的五种烈酒后劲，温和外表藏着深夜暴击。'],
      ['negroni', '内格罗尼', [7.8, 1, 3.8, 8.5, 0], '成熟深邃的草本苦甜，越品越有旧时代酒廊气息。'],
      ['dry-martini', '干马天尼', [9.2, .5, .5, 6, 0], '冷冽锋利，纯净烈度直击灵魂，适合不废话的夜晚。'],
      ['margarita', '玛格丽特', [6.5, 6.5, 3.5, 2.5, 0], '龙舌兰撞上青柠与橙香，盐霜杯沿是点睛一笔。'],
      ['blue-hawaii', '蓝色夏威夷', [4.2, 3.5, 6.8, 1, 1.5], '太平洋泻湖般的热带果甜，随手一拍就是海岛明信片。'],
      ['tequila-sunrise', '龙舌兰日出', [3.8, 3.5, 7.2, 1.2, 0], '石榴与橙汁勾勒出朝霞渐变，颜值与易饮度双满格。'],
      ['gin-tonic', '金汤力', [4, 2, 2.2, 5.8, 7.5], '杜松子草本与奎宁气泡的永恒搭档，冷静又上头。'],
      ['cuba-libre', '自由古巴', [4, 2.8, 6.2, 1.2, 7], '朗姆焦香融入冰可乐与青柠，把快乐调成碳酸频率。'],
      ['whiskey-sour', '威士忌酸', [5.8, 6, 5.2, 3, 0], '绵密泡沫包裹木桶烟熏与柠檬酸，入口温柔收尾有力。'],
      ['cosmopolitan', '大都会', [5.5, 5.2, 4.8, 1.8, 0], '曼哈顿霓虹下的宝石红优雅，酸甜利落带点小锋芒。'],
      ['black-russian', '黑俄罗斯', [7.2, .2, 5.2, 4.5, 0], '伏特加与咖啡力娇酒的暗夜碰撞，清醒与微醺同时在线。'],
      ['screwdriver', '螺丝起子', [3.8, 3.8, 5.8, .3, 0], '鲜橙特调，顺口得让人忘记杯里藏着烈酒。'],
      ['daiquiri', '得其利', [5.8, 6.2, 4.8, .5, 0], '朗姆酸甜平衡的教科书，极简配方见真章。'],
      ['mint-julep', '薄荷朱利普', [7.5, .5, 4.2, 5.5, 0], '威士忌与薄荷在碎冰中缓慢释放，清凉又霸道。'],
      ['grasshopper', '绿色蚱蜢', [3.5, .2, 7.5, 4.5, 0], '薄荷甜香交织的祖母绿甜品酒，丝滑如午夜冰淇淋。'],
      ['sidecar', '边车', [7, 5, 4.6, 1.5, 0], '白兰地与橙香的经典酸酒，优雅复古带点速度感。'],
      ['manhattan', '曼哈顿', [8.4, .3, 3.7, 5.8, 0], '威士忌、甜味与香料的深红夜色，爵士乐的最佳配角。'],
      ['espresso-martini', '浓缩咖啡马天尼', [7, .5, 5.8, 7, 0], '咖啡油脂泡沫与烈酒的夜生活开关，一口续命。'],
      ['moscow-mule', '莫斯科骡子', [4.5, 3, 4, 3.5, 8], '伏特加与姜汁啤酒的辛爽气泡，像一颗清冽的姜味闪电。'],
      ['paloma', '帕洛玛', [4.8, 6, 3.2, 2.5, 6], '西柚清苦撞上龙舌兰，比玛格丽特更轻盈耐喝。'],
      ['mai-tai', '迈泰', [6.2, 3.5, 5.5, 2, 1], '朗姆与杏仁的热带层次，浓郁果香背后暗藏酒劲。'],
      ['penicillin', '青霉素', [6.5, 5.3, 4.2, 5.8, 0], '姜香、蜂蜜与威士忌的温暖冲劲，专为深夜情绪开方。'],
      ['bloody-mary', '血腥玛丽', [5.5, 4, 2, 5.2, 0], '番茄鲜味与香料的早午餐经典，咸鲜醒神独树一帜。'],
      ['white-russian', '白俄罗斯', [5.8, .5, 5.5, 3.2, 0], '奶油、咖啡与伏特加的丝滑三重奏，温柔包裹味蕾。'],
      ['amaretto-sour', '杏仁酸', [4.8, 5.5, 7, 1.5, 0], '杏仁糖香的柔软酸甜，初试鸡尾酒零门槛的温柔派。'],
      ['dark-n-stormy', '黑暗风暴', [6.5, 2.5, 4.2, 4.5, 7], '黑朗姆和姜汁啤酒的辛辣风暴，层次感扑面而来。'],
      ['aviation', '航空', [6.8, 2.5, 4.5, 4.5, 0], '花香与金酒的清冷高空美学，入口如穿越云层。'],
      ['corpse-reviver', '尸体复苏者', [7.2, 5, 4.2, 3.5, 0], '柑橘、金酒与苦精的瞬间唤醒力，清脆利落。'],
      ['caipirinha', '卡琵莉亚', [4.8, 7, 4.5, 1.5, 0], '甘蔗烈酒与青柠的巴西节奏，热烈直接毫不拖泥带水。'],
      ['sazerac', '萨泽拉克', [8.7, .4, 2.5, 7.5, 0], '苦精、香料与威士忌的古典锋芒，老派玩家的暗号。'],
      ['clover-club', '四叶苜蓿', [5.2, 5.5, 5, 4, 0], '酸甜果香与绵密蛋白泡沫，粉雾质感浪漫拉满。']
    ];
    cocktails.forEach(([id, name, flavor, desc]) => this.registerCocktail({ id, name, flavor, desc }));
  }

  private registerPresets(): void {
    ([
      {
        id: 'tequila-sunrise',
        label: '龙舌兰日出',
        icon: '◒',
        badge: '直调分层',
        tagline: '石榴沉底 × 鲜橙渐层，经典颜值担当',
        glass: 'highball',
        glassPattern: 'vertical-ribs',
        ice: 'cubes',
        garnish: ['cherry', 'lime'],
        mixMode: 'build',
        pours: [{ id: 'grenadine', ml: 30 }, { id: 'orange-juice', ml: 90 }, { id: 'tequila', ml: 60 }]
      },
      {
        id: 'blue-hawaii',
        label: '蓝色夏威夷',
        icon: '◈',
        badge: '雪克摇和',
        tagline: '宝石蓝柑橘与菠萝果香，夏日微醺名片',
        glass: 'martini',
        glassPattern: 'smooth',
        ice: 'none',
        garnish: ['lime', 'umbrella'],
        mixMode: 'shake',
        pours: [{ id: 'white-rum', ml: 25 }, { id: 'vodka', ml: 25 }, { id: 'blue-curacao', ml: 15 }, { id: 'pineapple', ml: 90 }, { id: 'lime-juice', ml: 15 }, { id: 'simple-syrup', ml: 10 }]
      },
      {
        id: 'mojito',
        label: '清爽莫吉托',
        icon: '✦',
        badge: '碎冰直调',
        tagline: '碎冰、青柠与苏打气泡，一口吹来海风',
        glass: 'highball',
        glassPattern: 'hammered',
        ice: 'crushed',
        garnish: ['mint', 'lime'],
        mixMode: 'build',
        pours: [{ id: 'lime-juice', ml: 30 }, { id: 'simple-syrup', ml: 15 }, { id: 'white-rum', ml: 60 }, { id: 'soda', ml: 75 }]
      },
      {
        id: 'dark-abyss',
        label: '暗黑深水炸弹',
        icon: '◉',
        badge: '方冰烈度',
        tagline: '双烈酒叠加咖啡与薄荷，深夜炼金术',
        glass: 'rocks',
        glassPattern: 'diamond-cut',
        ice: 'block',
        garnish: ['cherry'],
        mixMode: 'shake',
        pours: [{ id: 'whiskey', ml: 45 }, { id: 'dark-rum', ml: 45 }, { id: 'kahlua', ml: 30 }, { id: 'mint-liqueur', ml: 30 }, { id: 'cola', ml: 30 }]
      }
    ] satisfies Preset[]).forEach((item) => this.registerPreset(item));
  }

  private registerRules(): void {
    this.registerRule({
      id: 'tea-latte', priority: 84,
      when: ({ ingredients }) => ['matcha', 'cream'].every(id => ingredients.some(i => i.id === id)),
      title: '《苔庭初雪》', badge: '隐藏菜单 · 茶室', similar: '抹茶拿铁',
      commentary: '抹茶在舌尖抢先落座，奶油赶来给它披了件外套。今晚吧台改开茶室。'
    });
    this.registerRule({
      id: 'soda-only', priority: 75,
      when: ({ ingredients }) => ingredients.every(i => i.id === 'soda'),
      title: '《气泡独奏》', badge: '隐藏菜单 · 极简', similar: '苏打水',
      commentary: '整间酒吧的瓶子都在等你选，最后只有苏打水上了台。仔细听，它还在鼓掌。'
    });
    this.registerRule({
      id: 'citrus', priority: 74,
      when: ({ flavor }) => flavor[1] >= 8,
      title: '《柠檬警报》', badge: '极限风味 · 酸', similar: '鲜榨柑橘汁',
      commentary: '还没碰到杯沿，腮帮子已经先举手了。试着加一点蜂蜜水，看酸度怎么变。'
    });
    this.registerRule({
      id: 'zero-proof',
      priority: 100,
      when: ({ abv, flavor }) => abv === 0 && flavor[2] >= 6.5,
      title: '《云端糖分核弹》',
      badge: '零酒精高甜 · 甜蜜暴击',
      similar: '热带果园无醇特饮',
      commentary: '一滴酒精都没加，但果香和甜度已经拉满。喝完不用叫代驾，建议直接发朋友圈晒出你的纯真。'
    });
    this.registerRule({
      id: 'chili', priority: 110,
      when: ({ ingredients }) => ingredients.some(item => item.id === 'chili-oil'),
      title: '《杯沿上的火苗》', badge: '辛香实验', similar: '自由创作',
      commentary: '辣椒油留下了一点红，经典酒谱里没有这杯的近亲。'
    });
    this.registerRule({
      id: 'dangerous',
      priority: 90,
      when: ({ abv, totalVolume }) => abv >= 32 && totalVolume >= 90,
      title: '《烈酒重奏》',
      badge: '烈度偏高',
      similar: '长岛冰茶 Pro Max',
      commentary: '纯烈酒重拳出击，这杯酒先和你的明天打了个招呼。如果朋友敢接这杯挑战，请务必提前帮他叫好车。'
    });
    this.registerRule({
      id: 'chili-coffee',
      priority: 112,
      when: ({ ingredients }) => ingredients.some((item) => item.id === 'chili-oil') && ingredients.some((item) => item.id === 'coffee'),
      title: '《清醒火山》',
      badge: '彩蛋配方 · 辛辣醒脑',
      similar: '深夜实验室特调',
      commentary: '辣椒油和浓缩咖啡握手成功，味蕾正在申请加班费。喝完这杯，凌晨三点你也能眼神清澈地改完方案。'
    });
    this.registerRule({
      id: 'wasabi-alert',
      priority: 111,
      when: ({ ingredients }) => ingredients.some((item) => item.id === 'wasabi'),
      title: '《山间一阵风》',
      badge: '山葵辛香',
      similar: '居酒屋隐藏惩罚杯',
      commentary: '你居然真的往酒杯里倒了山葵汁！第一口直冲天灵盖，第二口怀疑人生，绝对是聚会真心话大冒险的终极武器。'
    });
    this.registerRule({
      id: 'velvet-cloud',
      priority: 72,
      when: ({ ingredients, mixMode }) => mixMode === 'shake' && ingredients.some((item) => item.id === 'egg-white' || item.id === 'cream'),
      title: '《天鹅绒云泡》',
      badge: '绵密乳化 · 丝绒口感',
      similar: '云朵酸酒 / 奶油甜品特调',
      commentary: '雪克摇和把细腻泡沫打进了灵魂里，入口像吞下一小片云朵，尾调却藏着微醺的回响。'
    });
    this.registerRule({
      id: 'muddy',
      priority: 60,
      when: ({ ingredients, mixMode }) => {
        const colors = ingredients.map((item) => item.color.slice(1));
        const values = colors.flatMap((hex) => [
          parseInt(hex.slice(0, 2), 16),
          parseInt(hex.slice(2, 4), 16),
          parseInt(hex.slice(4, 6), 16)
        ]);
        return ingredients.length >= 3 && mixMode !== 'build' && Math.max(...values) < 190;
      },
      title: '《克苏鲁的凝视》',
      badge: '暗黑炼金术 · 光学坍缩',
      similar: '霍格沃茨魔药课实验品',
      commentary: '颜色在雪克壶里发生了光学湮灭，闭上眼喝，味道也许意外有层次——前提是你敢先闭上眼。'
    });
  }
}
