import { drops, shortName, translator, type Locale } from '../i18n';
import type { MixologyRegistry } from '../registry/MixologyRegistry';
import type { EngineState, Pour, Preset } from '../registry/types';

export interface Assessment {
  kind: 'classic' | 'variation' | 'original' | 'single';
  name: string;
  score: number | null;
  label: string;
  note: string;
  advice: string;
}

function proportions(pours: readonly Pour[]) {
  const total = pours.reduce((sum,p) => sum + p.ml, 0);
  const share = new Map<string, number>();
  for (const p of pours) share.set(p.id, (share.get(p.id) ?? 0) + p.ml / total);
  return share;
}

const modes = { build: '直调', stir: '搅拌', shake: '摇和' };
const notes: Record<string,string> = {
  'chili-oil': '辣椒油浮在杯口，第一口的主角已经换了人。',
  wasabi: '山葵比酒香早到一步，连隔壁的橄榄都醒了。',
  matcha: '抹茶把苦韵留得很长，等一等，再尝第二口。',
  'egg-white': '蛋白托起一层细泡，酸味也跟着圆润了些。',
  coffee: '烘焙香先到，咖啡的苦韵慢慢收尾。'
};

function signature(ids: string[], name: (id: string) => string, state: EngineState, t: ReturnType<typeof translator>) {
  const has = (id: string) => ids.includes(id);
  if (has('chili-oil') && has('coffee')) return '咖啡负责叫醒你，辣椒油负责让你不敢再睡。';
  if (has('wasabi') && has('chili-oil')) return '山葵走鼻尖，辣椒走舌尖。今晚两位都不肯让座。';
  if (has('wasabi') && has('brandy')) return '白兰地的果香还没开口，山葵先向鼻尖打了招呼。';
  if (has('wasabi')) return notes.wasabi;
  if (has('chili-oil')) return state.mixMode === 'build' ? notes['chili-oil'] : '辣椒油被打散了，歇一会儿，又悄悄浮回杯面。';
  if (has('matcha') && has('cream')) return '奶油落在抹茶上，茶的微苦从柔软里透出来。';
  if (has('matcha') && has('gin')) return '杜松子和抹茶在杯里相遇，一半松林，一半茶园。';
  if (has('matcha')) return notes.matcha;
  if (has('grapefruit') && has('blue-curacao')) return '蓝柑橘借了海的颜色，西柚却留下一点苦。';
  if (has('egg-white') && state.mixMode === 'shake') return notes['egg-white'];
  if (has('gin') && has('tonic')) return '汤力水的微苦散去，杜松子香还留在气泡里。';
  if (has('gin') && has('campari') && has('sweet-vermouth')) return '金巴利留下苦橙香，甜味美思把尾韵拉得很长。';
  if (has('tequila') && has('cointreau') && has('lime-juice')) return '青柠先声夺人，橙香一退，龙舌兰才慢慢显出来。';
  if (has('grenadine') && has('orange-juice') && state.mixMode === 'build') return '石榴糖浆沉进橙汁里，杯底藏着今天的日出。';
  if (has('coffee')) return notes.coffee;
  if (has('tomato') && has('worcester')) return '番茄的鲜味碰上伍斯特酱，早午餐可以开席了。';
  if (has('ginger') && has('honey')) return '蜂蜜把姜的辛辣藏了一会儿，收尾才露出来。';
  if (has('cacao') && has('mint-liqueur')) return '薄荷的凉意贴着可可香，像一颗刚拆开的夹心糖。';
  if (has('maraschino') && has('violette')) return '一抹紫罗兰落在樱桃香上，柠檬把尾韵收得很干净。';
  if (has('orgeat') && has('dark-rum')) return '杏仁的暖香托着黑朗姆，青柠在最后亮了一下。';
  if (ids.length === 1) return t('只选了{0}。这一次，就听它独奏。', name(ids[0]));
  const [a,b] = ids.map(name);
  if (state.garnishes.has('mint')) return t('薄荷先碰到鼻尖，接着才是{0}和{1}。', a, b);
  if (state.garnishes.has('rim-salt')) return t('杯沿一点盐，衬出了{0}与{1}的反差。', a, b);
  if (state.mixMode === 'stir') return t('吧勺绕了一圈，{0}和{1}的界线慢慢淡了。', a, b);
  if (state.mixMode === 'shake') return t('{0}与{1}在冰凉的细泡里相遇。', a, b);
  return t('{0}打头，{1}接过下半句。', a, b);
}

// Scores describe agreement with a house recipe. A taste vector alone cannot
// establish which ingredients, preparation or serving style were used.
export function assess(registry: MixologyRegistry, state: EngineState, locale: Locale = 'zh-CN'): Assessment {
  const t = translator(locale);
  const sep = locale === 'en' ? ', ' : '、';
  const actual = proportions([...state.pours, ...state.shakerPours]);
  const ids = [...actual.keys()].sort((a,b) => actual.get(b)! - actual.get(a)!);
  const name = (id: string) => shortName(t(registry.getIngredient(id)!.name));
  const note = t(signature(ids, name, state, t));
  const original = (advice: string, label = '自由创作') : Assessment =>
    ({ kind: ids.length === 1 ? 'single' : 'original', name:'', score:null, label:t(label), note, advice:t(advice) });
  if (ids.some(id => id === 'chili-oil' || id === 'wasabi')) {
    return original('这杯有自己的脾气，暂时没有相近的经典酒谱。想留住基酒香气，下次可以少放一点辛香料。','创意特调 · 辛香');
  }
  if (ids.length < 2) return original('再加入一种原料，就可以比较酒谱了。','单一原料');
  if (actual.has('matcha')) return original('茶香决定了这杯的走向。若想收住苦味，可以试试淡奶油或少量糖浆。','创意特调 · 茶香');

  let best: { recipe: Preset; overlap: number; missing: string[]; extra: string[]; rank: number } | undefined;
  for (const recipe of registry.presets.values()) {
    if (!registry.cocktails.some(c => c.id === recipe.id)) continue;
    const reference = proportions(recipe.pours);
    const shared = [...reference.keys()].filter(id => actual.has(id));
    if (shared.length < 2 || shared.length < reference.size * 0.65) continue;
    const bases = [...reference.keys()].filter(id => registry.getIngredient(id)?.category === 'spirits');
    if (bases.some(id => !actual.has(id))) continue;
    // Trace amounts cannot stand in for a defining ingredient.
    if (shared.some(id => actual.get(id)! < .25 * reference.get(id)!)) continue;
    if (recipe.id === 'mint-julep' && !state.garnishes.has('mint')) continue;
    const missing = [...reference.keys()].filter(id => !actual.has(id));
    const extra = ids.filter(id => !reference.has(id));
    const extraShare = extra.reduce((sum,id) => sum + actual.get(id)!,0);
    const overlap = shared.reduce((sum,id) => sum + Math.min(reference.get(id)!,actual.get(id)!),0);
    if (overlap < .59 || extraShare > .24 || extra.some(id => registry.getIngredient(id)?.category === 'spirits')) continue;
    if (extra.some(id => ['hot-sauce','worcester'].includes(id))) continue;
    const rank = overlap - .09 * missing.length - .07 * extra.length;
    if (!best || best.rank < rank) best = { recipe, overlap, missing, extra, rank };
  }

  if (!best) {
    const tip = actual.has('coffee') ? '这杯以烘焙香为线索。想往浓缩咖啡马天尼靠，可以试试伏特加和咖啡力娇酒。'
      : '现有酒谱里没有足够接近的一款。这杯就用你自己的名字吧。';
    return original(tip);
  }
  const {recipe, overlap, missing, extra} = best;
  const classic = registry.cocktails.find(c => c.id === recipe.id)!;
  const reference = proportions(recipe.pours);
  const tips: string[] = [];
  let penalty = 0;
  if (missing.length) tips.push(t('还缺{0}', missing.map(name).join(sep)));
  if (extra.length) tips.push(t('多了{0}', extra.map(name).join(sep)));
  if (overlap < 1-1e-6) {
    const [id] = [...reference.keys()].sort((a,b) => (actual.get(b) ?? 0)-reference.get(b)! - ((actual.get(a) ?? 0)-reference.get(a)!));
    if ((actual.get(id) ?? 0) > reference.get(id)! + .005) {
      tips.push(t('{0}占 {1}%，本店配方为 {2}%', name(id), Math.round(actual.get(id)!*100), Math.round(reference.get(id)!*100)));
    }
    tips.push(t('参考用量为{0}', recipe.pours.map(p => {
      const amount = registry.getIngredient(p.id)?.measure === 'dash' ? drops(locale, p.ml) : `${p.ml} ml`;
      return `${name(p.id)} ${amount}`;
    }).join(sep)));
  }
  const last = state.actions.at(-1);
  const prepared = recipe.mixMode === 'shake' ? state.actions.length === 1 && last?.type === 'shaker-pour'
    : recipe.mixMode === 'stir' ? last?.type === 'stir' && state.mixMode === 'stir' : state.mixMode === 'build';
  if (!prepared) {
    tips.push(recipe.mixMode === 'shake' ? '建议把全部原料一起摇和后滤入杯中' : t('建议用{0}法完成这杯酒', t(modes[recipe.mixMode])));
    penalty += 12;
  }
  if (prepared && recipe.mixMode === 'shake' && last?.type === 'shaker-pour' && !last.hasIce) {
    tips.push('干摇后再加冰摇和，降温并适度稀释');
    penalty += 7;
  }
  if (state.glassType !== recipe.glass) {
    tips.push(t('出品可换{0}', t(registry.getGlassware(recipe.glass).name)));
    penalty += 3;
  }
  if (state.iceType !== recipe.ice) {
    tips.push(t('本店选用{0}出品', t(registry.iceTypes.get(recipe.ice)!.name)));
    penalty += 4;
  }
  const absent = recipe.garnish.filter(id => !state.garnishes.has(id));
  if (absent.length) {
    tips.push(t('杯沿可补上{0}', absent.map(id => t(registry.garnishes.get(id)!.name)).join(sep)));
    penalty += 3;
  }
  const surplus = [...state.garnishes].filter(id => !recipe.garnish.includes(id));
  if (surplus.length) {
    tips.push(t('本店出品会省去{0}', surplus.map(id => t(registry.garnishes.get(id)!.name)).join(sep)));
    penalty += 3;
  }
  const exact = overlap > 1-1e-6 && !extra.length && !missing.length;
  const score = Math.max(0, Math.min(exact ? 100 : 96, Math.round(100*best.rank)) - penalty);
  const kind = exact && !penalty ? 'classic' : 'variation';
  const label = `${t(kind === 'classic' ? '经典复刻' : '接近')} · ${t(classic.name)} · ${score}%`;
  const advice = tips.length
    ? locale === 'en' ? tips.map(tip => t(tip)).join('. ')+'.' : tips.map(tip => t(tip)).join('。')+'。'
    : t('用量比例、手法和出品都与本店酒谱一致。');
  return {kind, name:t(classic.name), score, label, note, advice};
}
