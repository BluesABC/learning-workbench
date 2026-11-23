export function explicitPreferences(message: string) {
  if (/不要记住|别记住|不保存|假如|假设|例如|比如|如果/.test(message)) return [];
  const updates: { prefix: string; content: string }[] = [];
  const focus = message.match(
    /(?:以后|今后|记住|改为|改成)[^。！？\n]{0,20}?专注(?:时长|时间|每次)?[：:为是改成用\s]*(\d{1,4})\s*分钟/,
  );
  if (focus && Number(focus[1]) >= 1 && Number(focus[1]) <= 1440)
    updates.push({
      prefix: '专注时长偏好：',
      content: '专注时长偏好：' + Number(focus[1]) + '分钟',
    });
  const available = message.match(
    /(?:我|以后|记住)[^。！？\n]{0,12}?每天(?:有|能|可以|可用|学习|能学|投入)?[：:是为\s]*(\d{1,3})\s*(分钟|小时)/,
  );
  if (available) {
    const minutes = Number(available[1]) * (available[2] === '小时' ? 60 : 1);
    if (minutes >= 1 && minutes <= 1440)
      updates.push({ prefix: '每日学习时间：', content: '每日学习时间：' + minutes + '分钟' });
  }
  const level = message.match(
    /(?:我(?:的)?(?:目前|现在|当前)?(?:基础)?(?:是|为)|记住我)(零基础|初学者|有基础|熟练)/,
  );
  if (level) updates.push({ prefix: '当前学习基础：', content: '当前学习基础：' + level[1] });
  const period = [
    ...message.matchAll(
      /(?:我(?:现在|以后|更)?(?:喜欢|习惯|适合)|以后(?:改在|在)|现在改在|记住我喜欢)(早上|上午|中午|下午|晚上|夜间)([^。！？\n]{0,24})/g,
    ),
  ].at(-1);
  if (period)
    updates.push({
      prefix: '学习时段偏好：',
      content: '学习时段偏好：' + period[1] + period[2].trim(),
    });
  const distraction = message.match(
    /我(?:现在|经常|容易)?(?:在)?(早上|上午|中午|下午|晚上|夜间)(?:容易|经常|总是)(分心|走神|犯困)/,
  );
  if (distraction)
    updates.push({
      prefix: '专注干扰因素：',
      content: '专注干扰因素：' + distraction[1] + '容易' + distraction[2],
    });
  const goal = message.match(
    /我(?:现在|当前|的)?(?:学习)?目标(?:是|为|改成|改为|：|:)([^。！？\n]{1,120})/,
  );
  if (goal) updates.push({ prefix: '学习目标：', content: '学习目标：' + goal[1].trim() });
  return updates;
}
