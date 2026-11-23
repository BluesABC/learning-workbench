// Deterministic protocol fixture, not a real language model. Bound to loopback only.
import { createServer } from 'node:http';
const server = createServer(async (req, res) => {
  if (req.url === '/health') {
    res.end('ok');
    return;
  }
  let raw = '';
  for await (const c of req) raw += c;
  const body = JSON.parse(raw || '{}');
  if (req.url === '/v1/embeddings') {
    const texts = Array.isArray(body.input) ? body.input : [body.input];
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        object: 'list',
        data: texts.map((text, index) => {
          const embedding = Array(1024).fill(0);
          for (const ch of text) embedding[ch.codePointAt(0) % 1024] += 1;
          return { object: 'embedding', index, embedding };
        }),
        model: 'test-embedding',
        usage: { prompt_tokens: 10, total_tokens: 10 },
      }),
    );
    return;
  }
  const messages = body.messages || [];
  const user = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  if (user.includes('模拟失败') || (user.includes('备用模型') && body.model === 'test-model')) {
    res.statusCode = 503;
    res.end(JSON.stringify({ error: { message: 'fixture failure' } }));
    return;
  }
  if (body.response_format?.type === 'json_object') {
    const system = messages.find((m) => m.role === 'system')?.content || '';
    const oldRule = user.includes('老规矩') && system.includes('专注时长偏好：30分钟');
    const timer = !user.includes('以后') && /专注|暂停|结束计时|还有多久/.test(user);
    const history = messages
      .filter((message) => message.role === 'user')
      .map((message) => message.content)
      .join(' ');
    const collecting = history.includes('帮我制定学习计划');
    const goalKnown = history.includes('目标是学习Python');
    const timeKnown = history.includes('每天30分钟');
    const levelKnown = history.includes('我是零基础');
    const planMissing =
      collecting && !goalKnown
        ? 'goal'
        : collecting && !timeKnown
          ? 'available_time'
          : collecting && !levelKnown
            ? 'level'
            : null;
    const planRequest = user.includes('生成个性化学习计划') || (collecting && !planMissing);

    const action = user.includes('暂停')
      ? 'pause'
      : user.includes('结束计时')
        ? 'stop'
        : user.includes('还有多久')
          ? 'query'
          : 'start';
    const missing =
      timer &&
      action === 'start' &&
      !user.includes('25分钟') &&
      !oldRule &&
      !user.includes('继续专注');
    const decision = {
      intent: timer ? 'pomodoro' : planRequest ? 'plan' : 'chat',
      slots: {
        action: timer ? action : 'query',
        ...(timer && action === 'start'
          ? {
              duration: oldRule ? '30' : '25',
              plan_content: JSON.stringify({ mode: 'focus', countUp: false }),
            }
          : {}),
      },
      missing_slots: missing ? ['duration'] : [],
      tool_to_call: timer && !missing ? 'pomodoro_control' : planRequest ? 'plan_manager' : null,
      reply_message: missing ? '你想专注多少分钟？' : '这是结构化测试回复。',
    };
    if (planRequest) {
      const date = system.match(/当前北京时间日期：(\d{4}-\d{2}-\d{2})/)?.[1];
      decision.slots = {
        action: 'start',
        plan_content: JSON.stringify({
          action: 'create',
          goal: '学习 Python',
          availableTime: '每天30分钟',
          level: '零基础',
          plan: {
            title: '一周学习计划',
            startOn: date,
            endOn: date,
            dailyMinutes: 30,
            restWeekdays: [],
            assumptions: ['先安排基础练习'],
            tasks: ['阅读基础知识', '完成一次练习', '复盘学习成果'].map((title) => ({
              title,
              phase: '入门实践',
              dueOn: date,
              minutes: 10,
              doneWhen: '提交一份练习记录',
            })),
          },
        }),
      };
    }
    if (collecting && planMissing && !timer) {
      decision.intent = 'plan';
      decision.slots = { action: 'start' };
      decision.missing_slots = [planMissing];
      decision.tool_to_call = null;
      decision.reply_message = {
        goal: '你的学习目标是什么？',
        available_time: '你每天能安排多少学习时间？',
        level: '你目前的基础如何？',
      }[planMissing];
    }
    if (user.includes('流式测试'))
      decision.reply_message = '先确定一个小目标，再分解为每天能完成的任务。'.repeat(25);
    if (body.stream) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const content = JSON.stringify(decision);
      for (let index = 0; index < content.length; index += 4) {
        res.write(
          'data: ' +
            JSON.stringify({
              choices: [
                { delta: { content: content.slice(index, index + 4) }, finish_reason: null },
              ],
            }) +
            '\n\n',
        );
        await new Promise((resolve) => setTimeout(resolve, 3));
      }
      res.write(
        'data: ' +
          JSON.stringify({
            choices: [{ delta: {}, finish_reason: 'stop' }],
            usage: { total_tokens: 30 },
          }) +
          '\n\n',
      );
      res.end('data: [DONE]\n\n');
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(decision) } }],
        usage: { total_tokens: 30 },
      }),
    );
    return;
  }
  const date = messages
    .find((m) => m.role === 'system')
    ?.content.match(/北京时间日期是 (\d{4}-\d{2}-\d{2})/)?.[1];
  const revised = user.includes('每天只有20分钟');
  const invalid = user.includes('制定计划并模拟超额');
  const hasDraft = messages.some(
    (m) => m.role === 'system' && m.content.includes('"title":"一周学习计划"'),
  );
  let toolCall = null;
  if (messages.at(-1)?.role !== 'tool') {
    if (user.includes('制定计划') || user.includes('生成个性化学习计划') || (revised && hasDraft))
      toolCall = {
        id: 'tool_plan',
        type: 'function',
        function: {
          name: 'proposePlan',
          arguments: JSON.stringify({
            title: revised ? '调整后的学习计划' : '一周学习计划',
            startOn: date,
            endOn: date,
            dailyMinutes: revised || invalid ? 20 : 30,
            restWeekdays: [],
            assumptions: ['先安排基础练习'],
            tasks: ['阅读基础知识', '完成一次练习', '复盘学习成果'].map((title) => ({
              title,
              phase: '入门实践',
              dueOn: date,
              minutes: revised ? 6 : 10,
              doneWhen: '提交一份练习记录',
            })),
          }),
        },
      };
    else if (user.startsWith('读取计划ID:'))
      toolCall = {
        id: 'tool_plan_detail',
        type: 'function',
        function: {
          name: 'readPlan',
          arguments: JSON.stringify({
            id: user.slice('读取计划ID:'.length),
            page: 1,
            pendingOnly: true,
          }),
        },
      };
    else if (user.includes('知识检索'))
      toolCall = {
        id: 'tool_search',
        type: 'function',
        function: { name: 'searchKnowledge', arguments: JSON.stringify({ query: 'React 组件' }) },
      };
    else if (user.includes('查询学习'))
      toolCall = {
        id: 'tool_stats',
        type: 'function',
        function: { name: 'getStudySummary', arguments: '{}' },
      };
  }
  const content = toolCall
    ? null
    : messages.at(-1)?.role === 'tool'
      ? messages.at(-1).content.includes('超过每日')
        ? '任务超过每日预算，草案尚未生成。'
        : '已完成工具查询或生成草案。请查看待确认草案，确认后才会保存计划。'
      : user === '我想学英语'
        ? '你主要想练口语、准备考试，还是阅读英文资料？'
        : '这是本地协议测试回复。';
  if (!body.stream) {
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        id: 'test',
        object: 'chat.completion',
        created: 1,
        model: body.model,
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content, tool_calls: toolCall ? [toolCall] : undefined },
            finish_reason: toolCall ? 'tool_calls' : 'stop',
          },
        ],
        usage: { prompt_tokens: 20, completion_tokens: 20, total_tokens: 40 },
      }),
    );
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
  const emit = (delta, finish_reason = null) =>
    res.write(
      'data: ' +
        JSON.stringify({
          id: 'fixture',
          object: 'chat.completion.chunk',
          created: 1,
          model: body.model,
          choices: [{ index: 0, delta, finish_reason }],
        }) +
        '\n\n',
    );
  if (toolCall) {
    emit({ role: 'assistant', tool_calls: [{ index: 0, ...toolCall }] });
    emit({}, 'tool_calls');
  } else {
    emit({ role: 'assistant', content });
    emit({}, 'stop');
  }
  res.write(
    'data: ' +
      JSON.stringify({
        id: 'fixture',
        object: 'chat.completion.chunk',
        created: 1,
        model: body.model,
        choices: [],
        usage: { prompt_tokens: 20, completion_tokens: 20, total_tokens: 40 },
      }) +
      '\n\n',
  );
  res.end('data: [DONE]\n\n');
});
server.listen(3201, '127.0.0.1');
