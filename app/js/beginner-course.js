// Keep lesson IDs and the order of the three lines stable for saved progress and recorded audio.
export const lessons = [
  {
    id: "greetings", stage: "开口问候", title: "见面打招呼", scene: "在小区散步，遇到邻居。", lines: [
      { en: "Hello.", zh: "你好。", tip: "见到人时，微笑着说这一句就可以。", choices: ["再见。", "你好。", "谢谢。"] },
      { en: "Good morning.", zh: "早上好。", tip: "早晨见面时说，听到对方这样说也能用原句回答。", choices: ["早上好。", "下午好。", "晚上好。"] },
      { en: "Good evening.", zh: "晚上好。", tip: "晚上见面时用。睡前要说的是“Good night.”", choices: ["早上好。", "下午好。", "晚上好。"] },
    ],
  },
  {
    id: "thanks", stage: "开口问候", title: "道谢和回应", scene: "有人帮你提东西，你向对方道谢。", lines: [
      { en: "Thank you.", zh: "谢谢你。", tip: "别人帮忙或递来东西时都能说。", choices: ["谢谢你。", "对不起。", "请稍等。"] },
      { en: "You're welcome.", zh: "不客气。", tip: "听到 Thank you，就可以这样回应。", choices: ["早上好。", "我很好。", "不客气。"] },
      { en: "Thank you very much.", zh: "非常感谢你。", tip: "加上 very much，能表达更深的谢意。", choices: ["非常抱歉。", "非常感谢你。", "祝你愉快。"] },
    ],
  },
  {
    id: "polite", stage: "开口问候", title: "借过和道歉", scene: "在过道上想借过，不小心碰到了别人。", lines: [
      { en: "Excuse me.", zh: "麻烦借过一下。", tip: "想从别人身边经过时，先说这一句。", choices: ["请坐。", "慢慢走。", "麻烦借过一下。"] },
      { en: "I'm sorry.", zh: "对不起。", tip: "已经碰到了别人，就用这句道歉。", choices: ["对不起。", "我先走了。", "晚上好。"] },
      { en: "That's okay.", zh: "没关系。", tip: "别人向你道歉时，这样回答很自然。", choices: ["请等一下。", "没关系。", "真可惜。"] },
    ],
  },
  {
    id: "names", stage: "开口问候", title: "认识新朋友", scene: "参加社区活动，和身边的人互相介绍。", lines: [
      { en: "What's your name?", zh: "你叫什么名字？", tip: "name 是名字，问完后留点时间听对方回答。", choices: ["你住在哪里？", "你叫什么名字？", "你好吗？"] },
      { en: "My name is Li.", zh: "我叫李。", tip: "把 Li 换成自己的名字，再说一遍。", choices: ["我姓王。", "她叫李。", "我叫李。"] },
      { en: "Nice to meet you.", zh: "很高兴认识你。", tip: "第一次见面，彼此介绍完名字后说。", choices: ["很高兴认识你。", "好久不见。", "祝你一路平安。"] },
    ],
  },
  {
    id: "how-are-you", stage: "开口问候", title: "问候近况", scene: "碰见熟人，问问对方最近怎么样。", lines: [
      { en: "How are you?", zh: "你好吗？", tip: "跟熟人打完招呼，可以接着问这句。", choices: ["你好吗？", "你几岁了？", "你要去哪里？"] },
      { en: "I'm fine, thanks.", zh: "我很好，谢谢。", tip: "听到 How are you，可以用这句回答。", choices: ["我很忙，谢谢。", "我很好，谢谢。", "我很累，谢谢。"] },
      { en: "And you?", zh: "你呢？", tip: "回答完对方的问题，顺便问问对方。", choices: ["还有谁？", "是你吗？", "你呢？"] },
    ],
  },
  {
    id: "goodbye", stage: "开口问候", title: "说再见", scene: "和朋友聊完，准备各自回家。", lines: [
      { en: "Goodbye.", zh: "再见。", tip: "离开时说，和 Hello 正好一头一尾。", choices: ["你好。", "欢迎。", "再见。"] },
      { en: "See you tomorrow.", zh: "明天见。", tip: "已经约好明天再见面时说。", choices: ["明天见。", "一会儿见。", "下周见。"] },
      { en: "Good night.", zh: "晚安。", tip: "晚上告别或睡觉前用这句。", choices: ["早上好。", "晚安。", "下午好。"] },
    ],
  },
  {
    id: "family", stage: "日常生活", title: "介绍家人", scene: "翻开手机相册，给朋友看家人的照片。", lines: [
      { en: "This is my family.", zh: "这是我的家人。", tip: "指着全家福说，family 指一家人。", choices: ["这是我的家人。", "这是我的邻居。", "这是我的同事。"] },
      { en: "This is my daughter.", zh: "这是我女儿。", tip: "指着女儿的照片说，daughter 是女儿。", choices: ["这是我姐姐。", "这是我妈妈。", "这是我女儿。"] },
      { en: "This is my son.", zh: "这是我儿子。", tip: "前半句不变，把女儿换成儿子 son。", choices: ["这是我爸爸。", "这是我儿子。", "这是我弟弟。"] },
    ],
  },
  {
    id: "tea", stage: "日常生活", title: "招呼客人喝茶", scene: "朋友来家里做客，你问对方想不想喝茶。", lines: [
      { en: "Would you like some tea?", zh: "你想喝点茶吗？", tip: "想请客人喝水，可以把 tea 换成 water。", choices: ["你想吃点水果吗？", "你想喝点茶吗？", "你想喝点牛奶吗？"] },
      { en: "Yes, please.", zh: "好的，麻烦了。", tip: "别人问你要不要喝茶，想喝就这样说。", choices: ["好的，麻烦了。", "不用了，谢谢。", "请再说一遍。"] },
      { en: "No, thank you.", zh: "不用了，谢谢。", tip: "不想喝也可以礼貌地拒绝。", choices: ["好的，麻烦了。", "再来一杯，谢谢。", "不用了，谢谢。"] },
    ],
  },
  {
    id: "meals", stage: "日常生活", title: "吃饭了", scene: "在家吃饭，说说饿了、味道好、吃饱了。", lines: [
      { en: "I'm hungry.", zh: "我饿了。", tip: "想吃东西时说 hungry。", choices: ["我渴了。", "我累了。", "我饿了。"] },
      { en: "It's delicious.", zh: "真好吃。", tip: "尝过一口后，就可以这样夸做饭的人。", choices: ["太辣了。", "真好吃。", "太咸了。"] },
      { en: "I'm full.", zh: "我吃饱了。", tip: "别人还要给你添饭时，记得再说声谢谢。", choices: ["我吃饱了。", "我还饿着。", "我做好饭了。"] },
    ],
  },
  {
    id: "weather", stage: "日常生活", title: "聊聊天气", scene: "出门前看看窗外，和家人聊天气。", lines: [
      { en: "It's sunny today.", zh: "今天是晴天。", tip: "看到太阳，可以用 sunny 说天气晴朗。", choices: ["今天刮风。", "今天是晴天。", "今天下雪。"] },
      { en: "It's raining.", zh: "正在下雨。", tip: "看到雨正在下，就用 raining。", choices: ["天晴了。", "正在下雪。", "正在下雨。"] },
      { en: "Take an umbrella.", zh: "带把伞吧。", tip: "提醒家人出门别忘了伞，umbrella 是伞。", choices: ["带把伞吧。", "穿上外套吧。", "把窗关上吧。"] },
    ],
  },
  {
    id: "time", stage: "日常生活", title: "问时间", scene: "早上准备出门，问问现在几点了。", lines: [
      { en: "What time is it?", zh: "现在几点了？", tip: "想知道此刻的时间就问这句。", choices: ["现在几点了？", "今天星期几？", "你几点出门？"] },
      { en: "It's eight o'clock.", zh: "现在八点整。", tip: "把 eight 换成 nine，就成了九点整。", choices: ["现在七点整。", "现在八点整。", "现在九点整。"] },
      { en: "It's time to go.", zh: "该出发了。", tip: "快到约定的时间了，可以这样提醒大家。", choices: ["该吃饭了。", "该睡觉了。", "该出发了。"] },
    ],
  },
  {
    id: "phone", stage: "日常生活", title: "接个电话", scene: "家人打来电话，信号有些不稳定。", lines: [
      { en: "Can you hear me?", zh: "你听得见我说话吗？", tip: "电话刚接通，先确认对方听得见。", choices: ["你看得见我吗？", "你认识我吗？", "你听得见我说话吗？"] },
      { en: "I can't hear you.", zh: "我听不见你说话。", tip: "这次是你听不见对方，注意开头是 I。", choices: ["我听不见你说话。", "我听得见你说话。", "我看不见你。"] },
      { en: "I'll call you back.", zh: "我会给你回电话。", tip: "信号不好，想挂断再打回去时说。", choices: ["请给我回电话。", "我会给你回电话。", "我会给你发短信。"] },
    ],
  },
  {
    id: "fruit", stage: "出门办事", title: "买点水果", scene: "在水果摊问价，挑几个苹果。", lines: [
      { en: "How much is this?", zh: "这个多少钱？", tip: "指着想买的东西问，不知道英文名字也可以。", choices: ["这个有多重？", "这个多少钱？", "这个甜吗？"] },
      { en: "Two apples, please.", zh: "请给我两个苹果。", tip: "把 two 换成 three，就能买三个苹果。", choices: ["请给我两个苹果。", "请给我三个苹果。", "请给我两个橙子。"] },
      { en: "Can I have a bag?", zh: "能给我一个袋子吗？", tip: "买好东西想要袋子时说，bag 是袋子。", choices: ["能帮我称一下吗？", "能给我一张收据吗？", "能给我一个袋子吗？"] },
    ],
  },
  {
    id: "clothes", stage: "出门办事", title: "买衣服", scene: "看中了一件衣服，试穿后想换个尺码。", lines: [
      { en: "Can I try this on?", zh: "我能试穿这件吗？", tip: "指着衣服问店员，try on 就是试穿。", choices: ["我能试穿这件吗？", "这件能退吗？", "这件打折吗？"] },
      { en: "It's too small.", zh: "这件太小了。", tip: "试过觉得小了就说 too small。", choices: ["这件太大了。", "这件太贵了。", "这件太小了。"] },
      { en: "Do you have a larger size?", zh: "有大一号的吗？", tip: "想换小一点的，把 larger 换成 smaller。", choices: ["有小一号的吗？", "有大一号的吗？", "有别的颜色吗？"] },
    ],
  },
  {
    id: "restaurant", stage: "出门办事", title: "餐馆点菜", scene: "两个人去餐馆，找座位、看菜单、点餐。", lines: [
      { en: "A table for two, please.", zh: "麻烦安排两个人的座位。", tip: "进餐馆时告诉服务员有几位，two 是两位。", choices: ["麻烦拿两份菜单。", "麻烦上两杯茶。", "麻烦安排两个人的座位。"] },
      { en: "Can I see the menu?", zh: "能给我看看菜单吗？", tip: "坐下想看菜单时说，menu 是菜单。", choices: ["能给我拿杯水吗？", "能给我看看菜单吗？", "能给我换个座位吗？"] },
      { en: "I'd like this one.", zh: "我想要这个。", tip: "遇到不会读的菜名，指着菜单说就行。", choices: ["我想要这个。", "这个太多了。", "我不想要这个。"] },
    ],
  },
  {
    id: "payment", stage: "出门办事", title: "结账付款", scene: "在餐馆吃完饭，准备结账。", lines: [
      { en: "The check, please.", zh: "麻烦结账。", tip: "在美国餐馆用餐后，可以这样要账单。", choices: ["麻烦结账。", "麻烦加水。", "麻烦打包。"] },
      { en: "Can I pay by card?", zh: "可以刷卡吗？", tip: "想用银行卡付款时，先问这一句。", choices: ["可以付现金吗？", "可以刷卡吗？", "可以分开结账吗？"] },
      { en: "Can I get a receipt?", zh: "能给我一张收据吗？", tip: "付款后想拿小票时说，receipt 是收据。", choices: ["能给我一份菜单吗？", "能给我一个袋子吗？", "能给我一张收据吗？"] },
    ],
  },
  {
    id: "directions", stage: "出门办事", title: "问路和听方向", scene: "在商场找洗手间，听工作人员指路。", lines: [
      { en: "Where's the restroom?", zh: "洗手间在哪里？", tip: "先说 Excuse me，再问地点更有礼貌。", choices: ["电梯在哪里？", "洗手间在哪里？", "出口在哪里？"] },
      { en: "Go straight ahead.", zh: "一直往前走。", tip: "听到 straight，就知道要直走。", choices: ["往回走。", "往右转。", "一直往前走。"] },
      { en: "Turn left at the corner.", zh: "在拐角处左转。", tip: "left 是左边，right 是右边，听时留意方向。", choices: ["在拐角处左转。", "在拐角处右转。", "在拐角处等。"] },
    ],
  },
  {
    id: "bus", stage: "出门办事", title: "坐公交车", scene: "乘公交车去公园，确认路线和下车地点。", lines: [
      { en: "Where's the bus stop?", zh: "公交车站在哪里？", tip: "把上一课的 restroom 换成 bus stop，就能问车站。", choices: ["公园在哪里？", "火车站在哪里？", "公交车站在哪里？"] },
      { en: "Does this bus go to the park?", zh: "这辆车到公园吗？", tip: "上车前问司机，把 the park 换成你要去的地方。", choices: ["这辆车到公园吗？", "这辆车到机场吗？", "公园现在开门吗？"] },
      { en: "Is this my stop?", zh: "我该在这站下车吗？", tip: "已经告诉对方目的地后，可以这样确认。", choices: ["这是末班车吗？", "我该在这站下车吗？", "这站能换车吗？"] },
    ],
  },
  {
    id: "slowly", stage: "交流求助", title: "没听懂也能开口", scene: "对方说得太快，请对方放慢一点。", lines: [
      { en: "I'm learning English.", zh: "我正在学英语。", tip: "先告诉对方你在学英语，慢慢说就好。", choices: ["我在教英语。", "我正在学英语。", "我正在学中文。"] },
      { en: "I don't understand.", zh: "我没听懂。", tip: "听得见却不明白意思时，就说这句。", choices: ["我没听懂。", "我听不见。", "我明白了。"] },
      { en: "Could you speak more slowly?", zh: "能请你说慢一点吗？", tip: "听到对方语速太快，用 slowly 请求放慢。", choices: ["能请你说大声一点吗？", "能请你写下来吗？", "能请你说慢一点吗？"] },
    ],
  },
  {
    id: "repeat", stage: "交流求助", title: "请对方再说一遍", scene: "听地址时漏了几个字，想再确认一下。", lines: [
      { en: "Could you say that again?", zh: "能请你再说一遍吗？", tip: "again 是再一次，没听清就请对方重复。", choices: ["能请你再说一遍吗？", "能请你带我去吗？", "能请你等一下吗？"] },
      { en: "Could you write it down?", zh: "能请你写下来吗？", tip: "递上纸笔，或打开手机备忘录给对方。", choices: ["能请你读出来吗？", "能请你拼一下吗？", "能请你写下来吗？"] },
      { en: "I understand now.", zh: "我现在明白了。", tip: "确认听懂后，再加一句 Thank you 就很完整。", choices: ["我还是没明白。", "我现在明白了。", "我现在要走了。"] },
    ],
  },
  {
    id: "help", stage: "交流求助", title: "请人帮忙", scene: "在车站提着行李，想找电梯。", lines: [
      { en: "Could you help me?", zh: "能请你帮帮我吗？", tip: "有事情想请别人帮忙，可以先用这句话开口。", choices: ["需要我帮忙吗？", "你在等我吗？", "能请你帮帮我吗？"] },
      { en: "Where's the elevator?", zh: "电梯在哪里？", tip: "elevator 指上下楼的直梯。", choices: ["洗手间在哪里？", "电梯在哪里？", "楼梯在哪里？"] },
      { en: "Could you show me the way?", zh: "能请你给我指路吗？", tip: "不知道往哪边走，就请对方指一下方向。", choices: ["能请你给我指路吗？", "能请你替我买票吗？", "能请你帮我拿行李吗？"] },
    ],
  },
  {
    id: "lost-bag", stage: "交流求助", title: "找回丢失的包", scene: "在服务台告诉工作人员，你的包不见了。", lines: [
      { en: "I lost my bag.", zh: "我的包丢了。", tip: "把 bag 换成 phone，就能说手机丢了。", choices: ["我的包丢了。", "我找到包了。", "我想买个包。"] },
      { en: "It's a small black bag.", zh: "是个黑色的小包。", tip: "先说大小 small，再说颜色 black，最后说物品 bag。", choices: ["是个黑色的大包。", "是个黑色的小包。", "是个白色的小包。"] },
      { en: "My phone is inside.", zh: "我的手机在里面。", tip: "inside 是在里面，这里指在包里。", choices: ["我的钱包在里面。", "我的手机在家里。", "我的手机在里面。"] },
    ],
  },
  {
    id: "unwell", stage: "交流求助", title: "身体不舒服", scene: "在外面感觉不舒服，向身边的人求助。", lines: [
      { en: "I don't feel well.", zh: "我感觉不舒服。", tip: "说不清哪里不舒服，也可以先说这一句。", choices: ["我感觉好多了。", "我感觉不舒服。", "我想喝点水。"] },
      { en: "I need a doctor.", zh: "我需要看医生。", tip: "need 是需要，doctor 是医生。", choices: ["我需要休息。", "我需要一把椅子。", "我需要看医生。"] },
      { en: "Please call an ambulance.", zh: "请叫救护车。", tip: "紧急情况下，用这句话请身边的人叫救护车。", choices: ["请叫救护车。", "请叫出租车。", "请给我家人打电话。"] },
    ],
  },
  {
    id: "walk", stage: "交流求助", title: "约朋友去散步", scene: "和朋友约好明天在公园见面。", lines: [
      { en: "Are you free tomorrow?", zh: "你明天有空吗？", tip: "约人之前先问时间，这里的 free 是有空。", choices: ["你今天有空吗？", "你明天要上班吗？", "你明天有空吗？"] },
      { en: "Let's go for a walk.", zh: "我们去散步吧。", tip: "想邀请朋友一起做件事，就用 Let's 开头。", choices: ["我们去散步吧。", "我们去买菜吧。", "我们去喝茶吧。"] },
      { en: "Let's meet at the park at eight.", zh: "我们八点在公园见吧。", tip: "约好时间和地点，再用学过的“See you tomorrow.”道别。", choices: ["我们九点在公园见吧。", "我们八点在公园见吧。", "我们八点在车站见吧。"] },
    ],
  },
];
