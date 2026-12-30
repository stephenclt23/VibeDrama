import type {
  ComfyWorkflowDefinition,
  DramaProject,
  DramaSnapshot,
  MediaAsset,
  ProjectVersion,
} from '../types';

export const SEED_IMAGES = {
  heroTeahouse: '/src/assets/images/drama_hero_teahouse_1798595299433.jpg',
  linShen: '/src/assets/images/char_lin_shen_1798595298060.jpg',
  zhouMo: '/src/assets/images/char_zhou_mo_1798595297025.jpg',
  backroom: '/src/assets/images/scene_backroom_1798595298259.jpg',
  brassWatch: '/src/assets/images/prop_brass_watch_1798595298027.jpg',
};

export function createSnapshotFromProject(project: DramaSnapshot): DramaSnapshot {
  return JSON.parse(
    JSON.stringify({
      title: project.title,
      logline: project.logline,
      synopsis: project.synopsis,
      tone: project.tone,
      visualStyle: project.visualStyle,
      worldBackground: project.worldBackground,
      episodeCount: project.episodeCount,
      aspectRatio: project.aspectRatio,
      episodeDurationSec: project.episodeDurationSec,
      primaryLanguage: project.primaryLanguage,
      characters: project.characters,
      locations: project.locations,
      props: project.props,
      episodes: project.episodes,
    })
  ) as DramaSnapshot;
}

export function computeSnapshotStats(snapshot: DramaSnapshot): ProjectVersion['stats'] {
  const shots = snapshot.episodes.reduce((sum, ep) => sum + ep.shots.length, 0);
  const translatedSet = new Set<string>();
  snapshot.episodes.forEach((ep) =>
    ep.shots.forEach((s) => {
      Object.keys(s.translations || {}).forEach((lang) => translatedSet.add(lang));
    })
  );
  return {
    episodes: snapshot.episodes.length,
    shots,
    characters: snapshot.characters.length,
    locations: snapshot.locations.length,
    props: snapshot.props.length,
    translatedTracks: translatedSet.size,
  };
}

export function buildVersion(
  project: DramaSnapshot,
  label: string,
  note: string,
  branch = 'main'
): ProjectVersion {
  const snapshot = createSnapshotFromProject(project);
  return {
    id: `ver_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label,
    branch,
    note,
    createdAt: new Date().toISOString(),
    snapshot,
    stats: computeSnapshotStats(snapshot),
  };
}

export const INITIAL_PROJECT: DramaProject = (() => {
  const now = new Date().toISOString();
  const base: DramaSnapshot = {
    title: '霓虹茶館：第七夜',
    logline: '深夜巷弄裡的無名茶館只接待失眠者，直到一名鐘錶師帶著一隻倒走的黃銅懷錶，點出老闆娘七年前從未承認的失蹤案。',
    synopsis:
      '林深在大稻埕深巷經營一家只在午夜後開張的舊木茶館「春水」。每位推門而入的客人都想用一段記憶換取一夜好眠。第七個雨夜，神秘鐘錶師周默將一只裂面黃銅懷錶放在茶桌上，指針停在林深妹妹失蹤的時刻。隨著兩人的交鋒層層剝開，茶館後室裡藏著的七盞燈籠與三封未寄出的信，逐漸揭開一場橫跨七年的時間偽造騙局。',
    tone: '懸疑冷冽・帶暗湧情感與克制對白',
    visualStyle: '都市霓虹寫實電影感',
    worldBackground: '當代台北都會雨夜',
    episodeCount: 6,
    aspectRatio: '16:9',
    episodeDurationSec: 60,
    primaryLanguage: 'zh-TW',
    characters: [
      {
        id: 'char_lin_shen',
        name: '林深',
        role: '主角／茶館老闆娘',
        age: '32',
        appearance: '及肩黑長髮微濕，眼神沉靜銳利，右腕有一道極淡的舊燙傷疤。',
        outfit: '剪裁俐落的深灰長版風衣，內搭酒梅色絲質立領襯衫。',
        personality: '說話精煉克制，慣用反問試探對方底牌，內心背負妹妹失蹤的執念。',
        voicePersona: '低沉穩重、尾音冷靜微涼，情緒起伏藏於停頓之中。',
        suggestedVoice: 'Zephyr',
        visualPrompt:
          'Cinematic editorial portrait of an East Asian woman early 30s, calm sharp gaze, shoulder-length dark hair, tailored charcoal trench coat over deep plum silk collar, standing by rain-streaked wooden teahouse window, warm amber lantern key light, cool cyan night shadow, 50mm lens, shallow depth of field, film grain',
        negativePrompt: 'lowres, blurry, watermark, text, deformed hands, anime, oversaturated',
        referenceImageUrl: SEED_IMAGES.linShen,
      },
      {
        id: 'char_zhou_mo',
        name: '周默',
        role: '對手／古董鐘錶師',
        age: '35',
        appearance: '鼻樑上架著細框黃銅圓眼鏡，神情溫和卻令人難以看透，雙手骨節分明。',
        outfit: '深炭色麻花高領針織衫外搭復古粗呢背心。',
        personality: '慢條斯理、邏輯縝密，擅長用時間比喻揭穿謊言。',
        voicePersona: '磁性溫厚、節奏從容，關鍵句刻意放慢。',
        suggestedVoice: 'Charon',
        visualPrompt:
          'Cinematic editorial portrait of an East Asian man mid 30s, thin round brass spectacles, neat dark hair, dark knit turtleneck and vintage wool vest, antique clock workshop background, warm tungsten lamp lighting, 50mm portrait lens, prestige noir drama film still, photorealistic',
        negativePrompt: 'lowres, blurry, watermark, text, deformed, cartoon, plastic skin',
        referenceImageUrl: SEED_IMAGES.zhouMo,
      },
    ],
    locations: [
      {
        id: 'loc_teahouse_alley',
        name: '午夜茶館巷口',
        timeOfDay: '午夜暴雨',
        mood: '潮濕、幽微霓虹、孤絕感',
        description: '窄長石板巷弄，暖橘紙燈籠懸於老木門楣，地面積水映出遠方紅藍招牌光影。',
        visualPrompt:
          'Cinematic wide shot of traditional wooden teahouse in rain-slicked Taipei alleyway at midnight, glowing warm amber paper lanterns, wet dark slate pavement reflecting muted neon signs, atmospheric mist, 35mm anamorphic lens, Wong Kar-wai mood',
        negativePrompt: 'lowres, daytime, sunny, cartoon, watermark, modern mall',
        referenceImageUrl: SEED_IMAGES.heroTeahouse,
      },
      {
        id: 'loc_backroom',
        name: '茶館後室',
        timeOfDay: '深夜',
        mood: '低調密室、琥珀光影、暗流湧動',
        description: '深胡桃木矮茶桌，粗陶茶壺冒著熱氣，格子木窗外雨滴滑落映照城市散景。',
        visualPrompt:
          'Interior cinematic establishing shot of vintage wooden teahouse backroom at night, low dark walnut table with steaming clay teapot and two porcelain cups, rain-streaked lattice glass windows with blurred warm bokeh, hanging amber pendant lamp, chiaroscuro lighting',
        negativePrompt: 'lowres, cluttered, bright fluorescent light, people, text, watermark',
        referenceImageUrl: SEED_IMAGES.backroom,
      },
    ],
    props: [
      {
        id: 'prop_watch',
        name: '裂面黃銅懷錶',
        significance: '錶面停在七年前凌晨 01:17，內蓋刻著林深妹妹的名字縮寫。',
        material: '舊化雕刻黃銅、龜裂玻璃鏡面、銅鍊。',
        visualPrompt:
          'Close-up macro studio photography of antique engraved brass pocket watch with cracked glass bezel, resting on wet dark slate next to steaming ceramic oolong teacup, warm amber rim lighting, shallow depth of field, cinematic mystery drama still',
        negativePrompt: 'lowres, plastic, modern digital watch, hands, text overlay, watermark',
        referenceImageUrl: SEED_IMAGES.brassWatch,
      },
    ],
    episodes: [
      {
        id: 'ep_1',
        episodeNumber: 1,
        title: '倒走的零點十七分',
        summary: '暴雨午夜，周默闖入即將打烊的春水茶館，拿出一隻停在七年前的黃銅懷錶，逼林深回答那晚真正的最後一位客人是誰。',
        hook: '懷錶突然自己發出清脆滴答聲——而指針正在逆時針倒退。',
        targetDurationSec: 36,
        updatedAt: now,
        scriptMarkdown: `### 第 1 集：倒走的零點十七分

**場次 1｜外景・午夜茶館巷口・暴雨夜**
△ 大雨傾盆，石板巷映出遠處零星招牌光。木門楣下的暖橘燈籠在風裡輕晃。
△ 一道穿深灰風衣的身影（林深）站在窗內，目光停在巷尾緩步走近的男人身上。

**場次 2｜內景・茶館後室・夜**
△ 陶壺冒著細煙。周默解下大衣坐定，沒有碰熱茶，只將一隻裂面黃銅懷錶推過胡桃木桌面。

周默（溫和卻銳利）
「這家店只賣失眠者的安眠茶。可林小姐，妳這隻錶……已經七年沒睡著了。」

林深（指尖一頓，冷聲）
「你弄錯了，我從不修錶，也不收來路不明的遺物。」

△ 特寫：懷錶鏡面的裂紋橫切過羅馬數字 XII，秒針顫抖著倒退一格，發出刺耳的「喀」聲。

周默（微俯身）
「它不是遺物。今晚之前，它一直在妳妹妹的房間裡走動。」`,
        shots: [
          {
            id: 'shot_101',
            order: 1,
            sceneHeading: '外景・午夜茶館巷口・夜',
            durationSec: 6,
            framing: '全景',
            cameraMotion: 'zoom-in',
            cameraNote: '緩慢推進至暖光木門，營造孤絕氛圍',
            action: '午夜暴雨籠罩台北窄巷，暖橘燈籠映在濕漉漉的石板路上。',
            dialogue: '每座城市都有一盞不肯熄滅的燈，專等忘不了那一夜的人。',
            speaker: '旁白',
            voiceStyle: '低沉舒緩、帶故事懸疑感',
            audioNote: '密集雨聲漸入，遠處低頻合成器長音',
            characterNames: [],
            locationName: '午夜茶館巷口',
            propNames: [],
            visualPrompt:
              'Cinematic wide establishing shot of a quiet traditional wooden teahouse tucked inside a rain-slicked Taipei alleyway at midnight, glowing warm amber paper lanterns, wet dark slate reflections, misty noir atmosphere, 35mm film',
            negativePrompt: 'lowres, blurry, watermark, text, daytime',
            imageUrl: SEED_IMAGES.heroTeahouse,
            translations: {
              'en-US': {
                text: 'Every city keeps one lantern burning late, waiting for those who cannot forget that night.',
                voiceStyle: 'Quiet, atmospheric noir narrator',
              },
              'ja-JP': {
                text: 'どの街にも、あの夜を忘れられない者のために消えずに灯る提灯がある。',
                voiceStyle: '低く落ち着いたミステリー調ナレーション',
              },
            },
            status: 'ready',
          },
          {
            id: 'shot_102',
            order: 2,
            sceneHeading: '外景・茶館窗畔・夜',
            durationSec: 6,
            framing: '中景',
            cameraMotion: 'pan-right',
            cameraNote: '鏡頭沿著雨珠窗面微向右移，帶出林深側臉',
            action: '林深倚在茶館雨窗邊，警覺地望向巷弄另一頭逼近的腳步聲。',
            dialogue: '都過午夜十二點半了，誰還會在這場雨裡找茶喝？',
            speaker: '林深',
            voiceStyle: '輕聲自語、克制帶戒備',
            audioNote: '皮鞋踩過積水的清脆節奏聲',
            characterNames: ['林深'],
            locationName: '午夜茶館巷口',
            propNames: [],
            visualPrompt:
              'Medium portrait of East Asian woman early 30s in charcoal trench coat and plum silk collar standing beside rain-streaked teahouse window, warm amber key light, cool blue night bokeh, film noir cinematography',
            negativePrompt: 'lowres, blurry, watermark, text, smiling',
            imageUrl: SEED_IMAGES.linShen,
            translations: {
              'en-US': {
                text: 'It is past midnight. Who still walks through this rain looking for tea?',
                voiceStyle: 'Soft, guarded, restrained',
              },
              'ja-JP': {
                text: 'もう深夜十二時半を過ぎた。こんな雨の中、誰がお茶を飲みに来るのかしら。',
                voiceStyle: '静かで警戒心を帯びた声',
              },
            },
            status: 'ready',
          },
          {
            id: 'shot_103',
            order: 3,
            sceneHeading: '內景・茶館後室・夜',
            durationSec: 6,
            framing: '全景',
            cameraMotion: 'zoom-out',
            cameraNote: '由茶煙緩緩拉開至後室對峙空間',
            action: '陶壺冒著細煙，窗外雨滴滑落，靜謐後室隱含一觸即發的張力。',
            dialogue: '請進。今晚的烏龍茶，只泡給敢說真話的人。',
            speaker: '林深',
            voiceStyle: '禮貌卻保持距離',
            audioNote: '倒茶水聲與老木門輕輕關上的悶響',
            characterNames: ['林深'],
            locationName: '茶館後室',
            propNames: [],
            visualPrompt:
              'Interior establishing shot of vintage wooden teahouse backroom at night, steaming clay teapot and two cups on dark walnut table, rain droplets on lattice windows, warm amber pendant light',
            negativePrompt: 'lowres, blurry, watermark, text, bright daylight',
            imageUrl: SEED_IMAGES.backroom,
            translations: {
              'en-US': {
                text: 'Come in. Tonight’s oolong is only poured for those willing to tell the truth.',
                voiceStyle: 'Polite yet distant',
              },
              'ja-JP': {
                text: 'どうぞ。今夜の烏龍茶は、本当のことを話す客にしか淹れないの。',
                voiceStyle: '丁寧だが距離を置いた口調',
              },
            },
            status: 'ready',
          },
          {
            id: 'shot_104',
            order: 4,
            sceneHeading: '內景・茶館後室・夜',
            durationSec: 6,
            framing: '中景',
            cameraMotion: 'zoom-in',
            cameraNote: '緩推至周默鏡片反光，強化神秘感',
            action: '周默坐定後摘下眼鏡擦拭一瞬，再抬眼直視林深。',
            dialogue: '林小姐，我不是來買茶的。我想問妳，七年前的零點十七分，妳人在哪裡？',
            speaker: '周默',
            voiceStyle: '溫和緩慢、句尾帶壓迫感',
            audioNote: '鐘擺低沉的節奏聲開始融入背景',
            characterNames: ['周默'],
            locationName: '茶館後室',
            propNames: [],
            visualPrompt:
              'Medium portrait of East Asian man mid 30s with thin round brass spectacles, dark turtleneck and wool vest, moody warm tungsten lamp light in antique wooden workshop, sharp eyes, cinematic noir drama',
            negativePrompt: 'lowres, blurry, watermark, text, exaggerated expression',
            imageUrl: SEED_IMAGES.zhouMo,
            translations: {
              'en-US': {
                text: 'Miss Lin, I did not come for tea. Where were you at 12:17 AM, seven years ago?',
                voiceStyle: 'Calm, measured, quietly pressing',
              },
              'ja-JP': {
                text: '林さん、お茶を飲みに来たわけではありません。七年前の午前零時十七分、あなたはどこにいましたか。',
                voiceStyle: '穏やかで静かな圧のある話し方',
              },
            },
            status: 'ready',
          },
          {
            id: 'shot_105',
            order: 5,
            sceneHeading: '內景・茶館後室・夜',
            durationSec: 6,
            framing: '特寫',
            cameraMotion: 'zoom-in',
            cameraNote: '聚焦龜裂懷錶與茶霧，卡點秒針倒退',
            action: '周默將一隻裂面黃銅懷錶輕推過桌面，指針顫抖著逆轉一格。',
            dialogue: '它從沒停過。今晚之前，它一直在妳妹妹的房間裡倒著走。',
            speaker: '周默',
            voiceStyle: '壓低聲音、揭示震撼真相',
            audioNote: '清脆而詭譎的機械懷錶逆轉聲「喀——」',
            characterNames: ['周默'],
            locationName: '茶館後室',
            propNames: ['裂面黃銅懷錶'],
            visualPrompt:
              'Macro close-up of antique cracked brass pocket watch resting on wet dark slate beside steaming ceramic oolong teacup, dramatic warm amber rim lighting, shallow depth of field, mystery thriller cinema still',
            negativePrompt: 'lowres, blurry, watermark, text, modern clock',
            imageUrl: SEED_IMAGES.brassWatch,
            translations: {
              'en-US': {
                text: 'It never stopped. Until tonight, it has been ticking backward inside your sister’s room.',
                voiceStyle: 'Hushed, dramatic reveal',
              },
              'ja-JP': {
                text: '止まってなどいません。今夜まで、あなたの妹の部屋で逆向きに動き続けていたのです。',
                voiceStyle: '声を落とした衝撃的な告白',
              },
            },
            status: 'ready',
          },
          {
            id: 'shot_106',
            order: 6,
            sceneHeading: '內景・茶館後室・夜',
            durationSec: 6,
            framing: '特寫',
            cameraMotion: 'static',
            cameraNote: '定格凝視留白，收束本集懸念鉤子',
            action: '林深的指尖微微收緊，眼神瞬間冷下，整間茶館陷入雨聲外的死寂。',
            dialogue: '……你怎麼會有她抽屜裡的東西？',
            speaker: '林深',
            voiceStyle: '微顫卻極力壓住情緒',
            audioNote: '心跳低音一聲收尾，驟然靜音轉黑',
            characterNames: ['林深'],
            locationName: '茶館後室',
            propNames: ['裂面黃銅懷錶'],
            visualPrompt:
              'Dramatic cinematic close-up of East Asian woman beside rain-streaked glass window, warm amber side light, shock hidden behind calm sharp eyes, high contrast noir thriller ending frame',
            negativePrompt: 'lowres, blurry, watermark, text',
            imageUrl: SEED_IMAGES.linShen,
            translations: {
              'en-US': {
                text: '...How did you get something from her drawer?',
                voiceStyle: 'Barely trembling, tightly controlled',
              },
              'ja-JP': {
                text: '……なぜ、あの子の引き出しにあったものをあなたが持っているの。',
                voiceStyle: '微かに震えながらも感情を抑えた声',
              },
            },
            status: 'ready',
          },
        ],
      },
      {
        id: 'ep_2',
        episodeNumber: 2,
        title: '第二杯不加溫的茶',
        summary: '林深拒絕周默的指控，反手揭開七年前周默的鐘錶行曾收過匿名鉅款。兩人被迫在天亮前聯手解讀懷錶背蓋的微雕暗碼。',
        hook: '暗碼解開的座標，竟然就指向春水茶館的地板下方。',
        targetDurationSec: 60,
        updatedAt: now,
        scriptMarkdown: '尚未生成完整分集劇本，點擊「AI 生成劇本與分鏡」即可自動擴寫。',
        shots: [],
      },
    ],
  };

  return {
    ...base,
    id: 'proj_neon_teahouse',
    coverImageUrl: SEED_IMAGES.heroTeahouse,
    status: 'active',
    category: '懸疑短劇',
    tags: ['台北雨夜', '懸疑推理', '時間線反轉'],
    directorNotes: '維持暖橘紙燈籠與冷藍雨夜的雙色溫對比，林深與周默的對手戲節奏偏克制，善用鐘錶聲作為轉場。',
    createdAt: now,
    updatedAt: now,
    versions: [buildVersion(base, 'v1.0 初版企劃', '內建範例專案《霓虹茶館：第七夜》與第一集分鏡')],
    chatHistory: [
      {
        id: 'msg_welcome',
        role: 'assistant',
        content:
          '歡迎來到《霓虹茶館：第七夜》創作工作台。我可以協助你調整第一集的懸疑鉤子、潤飾林深與周默的潛台詞，或是直接產出第二集的分鏡節奏與 ComfyUI 攝影提示詞。隨時輸入想法即可開始！',
        createdAt: now,
      },
    ],
  };
})();

export const SECOND_STARTER_PROJECT: DramaProject = (() => {
  const now = new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString();
  const base: DramaSnapshot = {
    title: '凌晨三點的便利店',
    logline: '失業實習生在深夜值班時發現店內隱藏著一張「時間收據機」，每位客人都能用十秒未來換一碗溫熱的湯。',
    synopsis:
      '陳宇在台北東區巷尾的便利店上大夜班，意外啟動了只在凌晨 03:00 響起的舊收銀機。推門進來的客人各自帶著遺憾與執念：趕不上末班車的鋼琴手、想重聽一次母親叮嚀的計程車司機、以及試圖阻止一場車禍的自己。直到陳宇發現收據背面印著的餘額，其實是自己僅剩的記憶。',
    tone: '溫暖奇幻・帶都會療癒與輕懸疑反轉',
    visualStyle: '韓劇柔和暖調寫實',
    worldBackground: '當代台北都會雨夜',
    episodeCount: 12,
    aspectRatio: '9:16',
    episodeDurationSec: 60,
    primaryLanguage: 'zh-TW',
    characters: [
      {
        id: 'char_chen_yu',
        name: '陳宇',
        role: '主角／大夜班店員',
        age: '23',
        appearance: '短髮略亂，眼神疲憊但心地柔軟，穿著整齊的便利店深綠圍裙。',
        outfit: '寬鬆白 T 搭配深綠制服背心與名牌。',
        personality: '吐槽力強卻不忍心看人難過，關鍵時刻總會先替對方著想。',
        voicePersona: '清爽自然、帶一點熬夜微啞的青年聲線。',
        suggestedVoice: 'Puck',
        visualPrompt:
          'Vertical 9:16 cinematic film still of a tired but kind-eyed East Asian young man in his early 20s wearing a minimalist convenience store apron, soft fluorescent and warm tungsten aisle glow at 3 AM, shallow depth of field, natural Korean drama grading',
        negativePrompt: 'lowres, blurry, watermark, text, oversaturated',
      },
    ],
    locations: [
      {
        id: 'loc_konbini_3am',
        name: '巷尾便利店櫃台',
        timeOfDay: '凌晨三點',
        mood: '冷白螢光交織關東煮暖煙',
        description: '玻璃門貼著雨霧，收銀機旁放著一台年代久遠、會印出金色字跡的熱感應收據機。',
        visualPrompt:
          'Vertical cinematic interior of a quiet empty convenience store at 3 AM in Taipei, rainy glass storefront with soft city bokeh, warm steam rising from oden counter, moody nostalgic film tones',
        negativePrompt: 'lowres, daytime, crowds, watermark, text',
      },
    ],
    props: [
      {
        id: 'prop_receipt',
        name: '金色時間收據',
        significance: '印著交易者願意抵押的十秒未來片段。',
        material: '泛黃微溫的熱感應紙捲，邊緣印有淡金色時間戳。',
        visualPrompt:
          'Macro close-up of a warm glowing vintage thermal paper receipt with delicate gold timestamps lying on a dark convenience store counter, soft night bokeh, cinematic realism',
        negativePrompt: 'lowres, blurry, plastic, watermark',
      },
    ],
    episodes: [
      {
        id: 'ep_k1',
        episodeNumber: 1,
        title: '十秒換一碗關東煮',
        summary: '凌晨三點整，一名渾身濕透的陌生女孩衝進店裡，要求用她明天早上的面試機會換一碗熱湯。',
        hook: '陳宇撕下收據後，竟然在明細欄看到自己明天的名字。',
        targetDurationSec: 60,
        updatedAt: now,
        scriptMarkdown: '',
        shots: [],
      },
    ],
  };

  return {
    ...base,
    id: 'proj_midnight_konbini',
    status: 'draft',
    category: '都市奇幻',
    tags: ['直式短劇', '深夜療癒', '12集連載'],
    directorNotes: '9:16 構圖重點放在櫃台前後的視線交流與熱氣特寫，適合快速滑動的直式短劇節奏。',
    createdAt: now,
    updatedAt: now,
    versions: [buildVersion(base, 'v0.9 企劃草案', '建立都市奇幻直式短劇專案與角色原型')],
    chatHistory: [
      {
        id: 'msg_k_welcome',
        role: 'assistant',
        content: '《凌晨三點的便利店》專案已建立。需要我先生成第一集《十秒換一碗關東煮》的 8 鏡直式分鏡嗎？',
        createdAt: now,
      },
    ],
  };
})();

export const THIRD_STARTER_PROJECT: DramaProject = (() => {
  const now = new Date(Date.now() - 1000 * 60 * 60 * 24 * 2).toISOString();
  const base: DramaSnapshot = {
    title: '寒宮畫師',
    logline: '失勢的宮廷畫師被秘密召入冷宮繪製廢后肖像，卻在陳舊畫絹底層揭開一場篡改十年的遺詔騙局。',
    synopsis:
      '顧硯因一幅失真的先帝禦容被貶出畫院。某夜內侍密召他入冷宮替廢后沈氏重繪生前小像。顧硯以礦物顏料層層洗去舊墨，赫然發現每一筆重彩之下都藏著先帝親筆的暗印。兩位被宮牆遺棄的人決定在黎明大典前，用一幅假畫換回真正的歷史。',
    tone: '典雅肅殺・高反差燭光美學',
    visualStyle: '古裝電影感・厚塗光影',
    worldBackground: '架空古代京城王朝',
    episodeCount: 8,
    aspectRatio: '16:9',
    episodeDurationSec: 90,
    primaryLanguage: 'zh-TW',
    characters: [
      {
        id: 'char_gu_yan',
        name: '顧硯',
        role: '主角／被貶畫師',
        age: '31',
        appearance: '清瘦挺拔，雙手沾染微淡石青色礦粉，目光專注而克制。',
        outfit: '素灰棉麻長袍，外罩袖口微磨的靛青披帛。',
        personality: '外表溫順寡言，實則過目不忘、極具風骨。',
        voicePersona: '清朗低沉、字句舒緩沉著。',
        suggestedVoice: 'Charon',
        visualPrompt:
          'Cinematic period drama portrait of an East Asian royal painter in his early 30s, slate grey hanfu robe with indigo sash, candlelight illuminating mineral pigment dust on his hands, painterly shadows, 50mm lens',
        negativePrompt: 'lowres, anime, modern clothes, watermark, text',
      },
    ],
    locations: [
      {
        id: 'loc_cold_palace',
        name: '冷宮舊畫閣',
        timeOfDay: '子夜',
        mood: '殘雪映窗、幽暗燭影、歲月剝落',
        description: '斑駁朱漆窗櫺外飛雪無聲，長案上攤開半幅褪色絹畫與青瓷顏料盞。',
        visualPrompt:
          'Atmospheric historical palace chamber at midnight, peeling dark crimson lattice windows with gentle snow outside, warm flickering candles over silk scroll and celadon pigment bowls, prestige cinema production design',
        negativePrompt: 'lowres, bright sun, modern objects, text, watermark',
      },
    ],
    props: [
      {
        id: 'prop_scroll',
        name: '雙層暗紋絹畫',
        significance: '表層為廢后肖像，逆光顯現先帝密詔印痕。',
        material: '陳舊桑蠶絲畫絹、石青與硃砂礦彩。',
        visualPrompt:
          'Close-up cinematic still of an aged traditional silk scroll painting lit from behind by a single candle revealing subtle hidden calligraphy strokes, rich texture, dark moody background',
        negativePrompt: 'lowres, blurry, digital art, watermark',
      },
    ],
    episodes: [
      {
        id: 'ep_p1',
        episodeNumber: 1,
        title: '洗墨見舊痕',
        summary: '顧硯奉密旨夜入冷宮，發現前任畫師留下的廢畫竟被刻意塗上雙層鉛白。',
        hook: '燭火斜照絹背，一個鮮紅的先帝私印緩緩浮現。',
        targetDurationSec: 90,
        updatedAt: now,
        scriptMarkdown: '',
        shots: [],
      },
    ],
  };

  return {
    ...base,
    id: 'proj_palace_painter',
    status: 'finalized',
    category: '古裝權謀',
    tags: ['橫式電影感', '古裝懸疑', '8集完本'],
    directorNotes: '畫面採低調燭火明暗法，色盤鎖定朱暗紅、石青與素灰，避免高飽和鮮豔配色。',
    createdAt: now,
    updatedAt: now,
    versions: [buildVersion(base, 'v1.1 風格鎖定版', '確立古裝燭光美術基調與第一集企劃')],
    chatHistory: [],
  };
})();

export const INITIAL_PROJECTS: DramaProject[] = [
  INITIAL_PROJECT,
  SECOND_STARTER_PROJECT,
  THIRD_STARTER_PROJECT,
];

export function duplicateProject(source: DramaProject): DramaProject {
  const now = new Date().toISOString();
  const snap = createSnapshotFromProject(source);
  const copyTitle = `${source.title}（副本）`;
  return {
    ...snap,
    title: copyTitle,
    id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    coverImageUrl: source.coverImageUrl,
    status: 'draft',
    category: source.category || '懸疑短劇',
    tags: [...(source.tags || [])],
    directorNotes: source.directorNotes || '',
    createdAt: now,
    updatedAt: now,
    versions: [buildVersion({ ...snap, title: copyTitle }, 'v1.0 複製建立', `自《${source.title}》複製分支專案`)],
    chatHistory: [],
  };
}

export const INITIAL_ASSETS: MediaAsset[] = [
  {
    id: 'asset_hero_teahouse',
    projectId: INITIAL_PROJECT.id,
    kind: 'location',
    name: '午夜茶館巷口_主視覺.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 342000,
    dataUrl: SEED_IMAGES.heroTeahouse,
    tags: ['主視覺', '雨夜', '台北巷弄'],
    linkedEntityId: 'loc_teahouse_alley',
    source: 'seed',
    createdAt: INITIAL_PROJECT.createdAt,
  },
  {
    id: 'asset_lin_shen',
    projectId: INITIAL_PROJECT.id,
    kind: 'character',
    name: '林深_定裝參考圖.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 288000,
    dataUrl: SEED_IMAGES.linShen,
    tags: ['主角', '風衣', '暖冷光'],
    linkedEntityId: 'char_lin_shen',
    source: 'seed',
    createdAt: INITIAL_PROJECT.createdAt,
  },
  {
    id: 'asset_zhou_mo',
    projectId: INITIAL_PROJECT.id,
    kind: 'character',
    name: '周默_定裝參考圖.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 315000,
    dataUrl: SEED_IMAGES.zhouMo,
    tags: ['對手', '黃銅眼鏡', '鐘錶師'],
    linkedEntityId: 'char_zhou_mo',
    source: 'seed',
    createdAt: INITIAL_PROJECT.createdAt,
  },
  {
    id: 'asset_backroom',
    projectId: INITIAL_PROJECT.id,
    kind: 'location',
    name: '茶館後室_建立鏡頭.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 304000,
    dataUrl: SEED_IMAGES.backroom,
    tags: ['內景', '密室', '茶桌'],
    linkedEntityId: 'loc_backroom',
    source: 'seed',
    createdAt: INITIAL_PROJECT.createdAt,
  },
  {
    id: 'asset_watch',
    projectId: INITIAL_PROJECT.id,
    kind: 'prop',
    name: '裂面黃銅懷錶_特寫.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 265000,
    dataUrl: SEED_IMAGES.brassWatch,
    tags: ['關鍵道具', '特寫'],
    linkedEntityId: 'prop_watch',
    source: 'seed',
    createdAt: INITIAL_PROJECT.createdAt,
  },
];

export const DEFAULT_COMFY_WORKFLOWS: ComfyWorkflowDefinition[] = [
  {
    id: 'wf_default_sdxl',
    name: '電影寫實生圖（SDXL / Flux 通用）',
    purpose: 'character',
    description: '適用於角色定裝照、場景建立鏡與道具特寫的標準文字生圖工作流（API Format）。',
    updatedAt: new Date().toISOString(),
    workflowJson: {
      '3': {
        class_type: 'KSampler',
        _meta: { title: 'KSampler' },
        inputs: {
          seed: 420817,
          steps: 28,
          cfg: 6.5,
          sampler_name: 'dpmpp_2m',
          scheduler: 'karras',
          denoise: 1,
          model: ['4', 0],
          positive: ['6', 0],
          negative: ['7', 0],
          latent_image: ['5', 0],
        },
      },
      '4': {
        class_type: 'CheckpointLoaderSimple',
        _meta: { title: 'Load Checkpoint' },
        inputs: { ckpt_name: 'juggernautXL_v9Rundiffusionphoto2.safetensors' },
      },
      '5': {
        class_type: 'EmptyLatentImage',
        _meta: { title: 'Empty Latent Image' },
        inputs: { width: 1216, height: 832, batch_size: 1 },
      },
      '6': {
        class_type: 'CLIPTextEncode',
        _meta: { title: 'Positive Prompt' },
        inputs: {
          text: 'cinematic film still, moody lighting, 35mm lens',
          clip: ['4', 1],
        },
      },
      '7': {
        class_type: 'CLIPTextEncode',
        _meta: { title: 'Negative Prompt' },
        inputs: {
          text: 'lowres, blurry, watermark, text, deformed',
          clip: ['4', 1],
        },
      },
      '8': {
        class_type: 'VAEDecode',
        _meta: { title: 'VAE Decode' },
        inputs: { samples: ['3', 0], vae: ['4', 2] },
      },
      '9': {
        class_type: 'SaveImage',
        _meta: { title: 'Save Image' },
        inputs: { filename_prefix: 'cinedraft_shot', images: ['8', 0] },
      },
    },
    params: [
      {
        id: 'p_prompt',
        label: '正向畫面提示詞',
        nodeId: '6',
        inputKey: 'text',
        type: 'textarea',
        binding: 'prompt',
        defaultValue: 'cinematic film still, moody amber lighting, 35mm lens',
        description: '自動綁定分鏡或角色／場地的英文 visualPrompt',
      },
      {
        id: 'p_neg',
        label: '負向提示詞',
        nodeId: '7',
        inputKey: 'text',
        type: 'textarea',
        binding: 'negative_prompt',
        defaultValue: 'lowres, blurry, watermark, text, deformed',
      },
      {
        id: 'p_seed',
        label: '隨機種子 (Seed)',
        nodeId: '3',
        inputKey: 'seed',
        type: 'seed',
        binding: 'seed',
        defaultValue: 420817,
      },
      {
        id: 'p_steps',
        label: '採樣步數 (Steps)',
        nodeId: '3',
        inputKey: 'steps',
        type: 'number',
        binding: 'steps',
        defaultValue: 28,
      },
      {
        id: 'p_cfg',
        label: 'CFG 強度',
        nodeId: '3',
        inputKey: 'cfg',
        type: 'number',
        binding: 'cfg',
        defaultValue: 6.5,
      },
      {
        id: 'p_width',
        label: '輸出寬度',
        nodeId: '5',
        inputKey: 'width',
        type: 'number',
        binding: 'width',
        defaultValue: 1216,
      },
      {
        id: 'p_height',
        label: '輸出高度',
        nodeId: '5',
        inputKey: 'height',
        type: 'number',
        binding: 'height',
        defaultValue: 832,
      },
      {
        id: 'p_ckpt',
        label: 'Checkpoint 模型檔名',
        nodeId: '4',
        inputKey: 'ckpt_name',
        type: 'text',
        binding: 'none',
        defaultValue: 'juggernautXL_v9Rundiffusionphoto2.safetensors',
      },
    ],
  },
  {
    id: 'wf_default_i2v',
    name: '圖生影片範例（LoadImage + Video Prompt）',
    purpose: 'video',
    description: '示範將分鏡參考圖上傳至外部 ComfyUI 並結合運鏡 Prompt 生成動態短片的參數對應。',
    updatedAt: new Date().toISOString(),
    workflowJson: {
      '10': {
        class_type: 'LoadImage',
        _meta: { title: 'Input Reference Frame' },
        inputs: { image: 'reference.png' },
      },
      '11': {
        class_type: 'CLIPTextEncode',
        _meta: { title: 'Motion Prompt' },
        inputs: { text: 'subtle slow dolly push in, rain falling outside window' },
      },
      '12': {
        class_type: 'SaveAnimatedWEBP',
        _meta: { title: 'Save Output' },
        inputs: { filename_prefix: 'cinedraft_i2v', fps: 16, images: ['10', 0] },
      },
    },
    params: [
      {
        id: 'v_img',
        label: '起始參考圖',
        nodeId: '10',
        inputKey: 'image',
        type: 'image',
        binding: 'character_ref',
        defaultValue: 'reference.png',
        description: '執行前將自動透過 /api/comfyui/upload-image 上傳',
      },
      {
        id: 'v_prompt',
        label: '運鏡動態提示詞',
        nodeId: '11',
        inputKey: 'text',
        type: 'textarea',
        binding: 'prompt',
        defaultValue: 'subtle slow dolly push in, rain falling outside window',
      },
      {
        id: 'v_prefix',
        label: '輸出檔名前綴',
        nodeId: '12',
        inputKey: 'filename_prefix',
        type: 'text',
        binding: 'filename_prefix',
        defaultValue: 'cinedraft_i2v',
      },
    ],
  },
];
