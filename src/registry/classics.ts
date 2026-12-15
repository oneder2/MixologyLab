import type { Preset } from './types';

type Formula = [id: string, label: string, glass: string, ice: Preset['ice'], mix: Preset['mixMode'],
  garnish: Preset['garnish'], portions: [string, number][]];

const formulas: Formula[] = [
  ['long-island','长岛冰茶','highball','cubes','build',['lime'],[['gin',15],['white-rum',15],['tequila',15],['vodka',15],['cointreau',15],['lemon-juice',25],['simple-syrup',15],['cola',60]]],
  ['grasshopper','绿色蚱蜢','martini','none','shake',[],[['mint-liqueur',30],['cacao',30],['cream',30]]],
  ['mai-tai','迈泰','rocks','crushed','shake',['mint','lime'],[['white-rum',30],['dark-rum',30],['cointreau',15],['orgeat',15],['lime-juice',25]]],
  ['penicillin','青霉素','rocks','block','shake',[],[['whiskey',60],['honey',15],['ginger',10],['lemon-juice',25]]],
  ['bloody-mary','血腥玛丽','highball','cubes','stir',['lime'],[['vodka',45],['tomato',90],['lemon-juice',15],['worcester',2],['hot-sauce',2]]],
  ['amaretto-sour','杏仁酸','rocks','cubes','shake',['cherry'],[['amaretto',50],['lemon-juice',25],['simple-syrup',5],['egg-white',15]]],
  ['aviation','航空','martini','none','shake',['cherry'],[['gin',45],['maraschino',15],['violette',5],['lemon-juice',15]]],
  ['corpse-reviver','尸体复苏者','martini','none','shake',['orange-peel'],[['gin',25],['cointreau',25],['lillet',25],['lemon-juice',25],['absinthe',1]]],
  ['caipirinha','卡琵莉亚','rocks','crushed','build',['lime'],[['cachaca',60],['lime-juice',25],['simple-syrup',15]]],
  ['sazerac','萨泽拉克','rocks','none','stir',[],[['brandy',50],['simple-syrup',5],['peychaud',2],['absinthe',1]]],
  ['clover-club','四叶苜蓿','martini','none','shake',[],[['gin',45],['raspberry',15],['lemon-juice',15],['egg-white',15]]],
  ['negroni','内格罗尼','rocks','block','stir',['orange-peel'],[['gin',30],['campari',30],['sweet-vermouth',30]]],
  ['manhattan','曼哈顿','martini','none','stir',['cherry'],[['whiskey',50],['sweet-vermouth',20],['bitters-angostura',1]]],
  ['dry-martini','干马天尼','martini','none','stir',['olive-pick'],[['gin',60],['dry-vermouth',10]]],
  ['paloma','帕洛玛','highball','cubes','build',['lime','rim-salt'],[['tequila',45],['lime-juice',15],['grapefruit',75],['soda',45]]],
  ['dark-n-stormy','黑暗风暴','highball','cubes','build',['lime'],[['ginger-beer',100],['dark-rum',60]]],
  ['mint-julep','薄荷朱利普','rocks','crushed','build',['mint'],[['whiskey',60],['simple-syrup',10]]],
  ['gin-tonic','金汤力','highball','cubes','build',['lime'],[['gin',45],['tonic',120]]],
  ['margarita','玛格丽特','martini','none','shake',['lime','rim-salt'],[['tequila',45],['cointreau',20],['lime-juice',25]]],
  ['whiskey-sour','威士忌酸','rocks','block','shake',['cherry'],[['whiskey',60],['lemon-juice',30],['simple-syrup',15],['egg-white',15]]],
  ['espresso-martini','浓缩咖啡马天尼','martini','none','shake',[],[['vodka',45],['coffee',30],['kahlua',20]]],
  ['cuba-libre','自由古巴','highball','cubes','build',['lime'],[['white-rum',45],['lime-juice',15],['cola',120]]],
  ['daiquiri','得其利','martini','none','shake',['lime'],[['white-rum',60],['lime-juice',25],['simple-syrup',15]]],
  ['black-russian','黑俄罗斯','rocks','sphere','stir',[],[['vodka',50],['kahlua',25]]],
  ['white-russian','白俄罗斯','rocks','cubes','build',[],[['vodka',45],['kahlua',30],['cream',30]]],
  ['moscow-mule','莫斯科骡子','highball','cubes','build',['mint','lime'],[['vodka',45],['lime-juice',15],['ginger-beer',120]]],
  ['cosmopolitan','大都会','martini','none','shake',['lime'],[['vodka',40],['cointreau',15],['cranberry',30],['lime-juice',15]]],
  ['sidecar','边车','martini','none','shake',['rim-sugar'],[['brandy',50],['cointreau',20],['lemon-juice',20]]],
  ['screwdriver','螺丝起子','highball','cubes','stir',[],[['vodka',45],['orange-juice',105]]]
];

export const classics: Preset[] = formulas.map(([id,label,glass,ice,mixMode,garnish,portions]) => ({
  id, label, glass, ice, mixMode, garnish, icon: '◇',
  pours: portions.map(([id,ml]) => ({ id,ml }))
}));
