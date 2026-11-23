'use client';
import { requestWithReadRetry } from '@/lib/http/client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import {
  ArrowUpRight,
  Check,
  CheckCheck,
  Clock3,
  Flame,
  Flag,
  Plus,
  Pause,
  Play,
  Square,
  MoreHorizontal,
  CalendarDays,
  Leaf,
  Route,
  FileText,
  ArrowRight,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { focusClock } from './focus-clock';
import { PlanImport } from '@/features/plans/import-panel';
type Task = {
  id: string;
  title: string;
  done: boolean;
  dueOn: string | null;
  priority: string;
  completedAt: string | null;
};
type Plan = {
  id: string;
  title: string;
  description: string;
  status: string;
  markdown: string;
  tasks: Task[];
};
type Focus = {
  mode?: string;
  targetSeconds?: number | null;
  id: string;
  startedAt: string;
  endedAt: string | null;
  pausedAt: string | null;
  segmentStartedAt: string | null;
  seconds: number;
  status: string;
};
export type State = {
  serverNow: number;
  plans: Plan[];
  checked: boolean;
  focus: Focus[];
  day: string;
  checkinDays: string[];
  trend: { day: string; minutes: number }[];
};
type Save = (value: unknown) => Promise<boolean>;
function FocusStation({
  active,
  busy,
  elapsed,
  save,
}: {
  active?: Focus;
  busy: boolean;
  elapsed: number;
  save: Save;
}) {
  const [expanded, setExpanded] = useState(false);
  const [closing, setClosing] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLDivElement>(null);
  const exit = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!expanded) return;
    const returnFocus = trigger.current?.querySelector<HTMLButtonElement>('button');
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.showModal();
    exit.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      returnFocus?.focus();
    };
  }, [expanded]);
  function close() {
    setClosing(true);
  }
  function finishClose() {
    dialog.current?.close();
    setExpanded(false);
    setClosing(false);
  }
  useEffect(() => {
    if (!closing) return;
    const timeout = window.setTimeout(finishClose, 450);
    return () => window.clearTimeout(timeout);
  }, [closing]);
  async function operate(body: { action: string; id?: string }) {
    const ok = await save(body);
    if (ok && body.action === 'start') setExpanded(true);
    if (ok && (body.action === 'finish' || body.action === 'cancel')) close();
  }
  const station = (
    <section className="focus-station">
      <div className="focus-heading">
        <span className="eyebrow">A MOMENT FOR YOURSELF</span>
        <span className="focus-live">
          <i />
          {active ? (active.pausedAt ? '暂停中' : '专注中') : '准备好了吗'}
        </span>
      </div>
      <div className="focus-orb">
        <div className="focus-ring" />
        <Leaf size={22} />
        <p>
          {active?.mode === 'break' ? '休息时间' : '专注时间'}
          {active?.targetSeconds ? ' · 倒计时' : ''}
        </p>
        <strong role="timer">
          {active
            ? `${String(Math.floor((active.targetSeconds ? Math.max(0, active.targetSeconds - elapsed) : elapsed) / 60)).padStart(2, '0')}:${String((active.targetSeconds ? Math.max(0, active.targetSeconds - elapsed) : elapsed) % 60).padStart(2, '0')}`
            : '00:00'}
        </strong>
        <span>
          {active
            ? active.pausedAt
              ? '已暂停，休息一下再继续'
              : '已专注，让注意力慢慢沉下来'
            : '一次只做一件事，就很好。'}
        </span>
      </div>
      <div className="focus-actions">
        {active ? (
          <>
            <Button
              disabled={busy}
              onClick={() =>
                operate({ action: active.pausedAt ? 'resume' : 'pause', id: active.id })
              }
            >
              {active.pausedAt ? <Play size={15} /> : <Pause size={15} />}{' '}
              {active.pausedAt ? '继续专注' : '暂停'}
            </Button>
            <Button
              disabled={busy}
              className="focus-end"
              onClick={() => operate({ action: 'finish', id: active.id })}
            >
              <Square size={13} />
              结束并记录
            </Button>
            <button
              className="focus-cancel"
              disabled={busy}
              onClick={() => {
                if (window.confirm('取消本次专注？本次时长不会计入统计。'))
                  operate({ action: 'cancel', id: active.id });
              }}
            >
              取消本次
            </button>
          </>
        ) : (
          <Button disabled={busy} onClick={() => operate({ action: 'start' })}>
            <Play size={15} />
            开始专注
          </Button>
        )}
      </div>
      {active && !expanded && (
        <Button disabled={busy} onClick={() => setExpanded(true)}>
          展开专注
        </Button>
      )}
      <small>时长自动记录 · 刷新后继续计时</small>
    </section>
  );
  return (
    <>
      <div ref={trigger}>{station}</div>
      {expanded &&
        createPortal(
          <dialog
            ref={dialog}
            aria-label="专注时间"
            className={'focus-overlay' + (closing ? ' is-closing' : '')}
            onCancel={(event) => {
              event.preventDefault();
              close();
            }}
            onTransitionEnd={(event) => {
              if (closing && event.target === event.currentTarget) finishClose();
            }}
          >
            <div className="focus-overlay-toolbar">
              <span>把这一刻，留给自己</span>
              <button ref={exit} type="button" onClick={close}>
                收起专注 ↓
              </button>
            </div>
            <div className="dedicated-focus">{station}</div>
          </dialog>,
          document.body,
        )}
    </>
  );
}
export function Learning({
  mode = 'plans',
  initialData,
}: {
  mode?: 'today' | 'plans' | 'focus';
  initialData?: State;
}) {
  const saving = useRef(false);
  const [data, setData] = useState<State | null>(initialData ?? null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(initialData?.serverNow ?? 0);
  const [showArchived, setShowArchived] = useState(false);
  useEffect(() => {
    if (!initialData)
      requestWithReadRetry('/api/learning')
        .then(async (r) => {
          if (!r.ok) throw Error('请先登录后使用学习功能');
          const latest: State = await r.json();
          setNow(latest.serverNow);
          setData(latest);
        })
        .catch((e) => setError(e.message));
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [initialData]);
  useEffect(() => {
    let live = true;
    const refresh = () => {
      requestWithReadRetry('/api/learning', { cache: 'no-store' })
        .then(async (response) => {
          if (response.ok && live) {
            const latest: State = await response.json();
            if (live) {
              setData(latest);
              setNow(latest.serverNow);
            }
          }
        })
        .catch(() => {
          if (live) setError('计时状态暂未同步，请稍后刷新');
        });
    };
    const active = data?.focus.find((session) => !session.endedAt);
    const remaining = active ? focusClock(active, data?.serverNow ?? 0).remaining : null;
    const timer =
      active && !active.pausedAt && remaining !== null
        ? window.setTimeout(refresh, Math.max(100, remaining * 1000))
        : undefined;
    window.addEventListener('learning-state-changed', refresh);
    return () => {
      live = false;
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener('learning-state-changed', refresh);
    };
  }, [data]);
  async function save(body: unknown) {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const r = await requestWithReadRetry('/api/learning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      setNow(d.serverNow);
      setData(d);
      return true;
    } catch (e) {
      // A lost response can follow a committed start. Recover before offering a retry.
      if ((body as { action?: string }).action === 'start') {
        try {
          const recovered = await requestWithReadRetry('/api/learning', { cache: 'no-store' });
          if (recovered.ok) {
            const latest: State = await recovered.json();
            if (latest.focus.some((session) => !session.endedAt)) {
              setNow(latest.serverNow);
              setData(latest);
              return true;
            }
          }
        } catch {
          /* Keep the original error and allow an explicit retry. */
        }
      }
      setError(e instanceof Error ? e.message : '保存失败');
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  if (!data)
    return (
      <section className="loading-card" role="status">
        {error || '正在打开你的学习空间…'}
      </section>
    );
  const active = data.focus.find((f) => !f.endedAt);
  const elapsed = active ? focusClock(active, now).elapsed : 0;
  if (mode === 'focus')
    return (
      <main className="dedicated-focus">
        <Link className="focus-back" href="/today">
          ← 返回今天
        </Link>
        <h1 className="sr-only">专注空间</h1>
        {error && <p role="alert">{error}</p>}
        <FocusStation active={active} busy={busy} elapsed={elapsed} save={save} />
      </main>
    );
  const activePlans = data.plans.filter((p) => p.status === 'active');
  const allTasks = activePlans.flatMap((p) => p.tasks);
  const done = allTasks.filter((t) => t.done).length;
  const focusToday = data.focus
    .filter(
      (f) =>
        f.mode !== 'break' &&
        f.endedAt &&
        new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(
          new Date(f.endedAt),
        ) === data.day,
    )
    .reduce((s, f) => s + f.seconds, 0);
  const pending = allTasks.filter((t) => !t.done && (!t.dueOn || t.dueOn <= data.day));
  const summary = [
    {
      label: mode === 'today' ? '今日专注' : '进行中的计划',
      value: mode === 'today' ? Math.floor(focusToday / 60) : activePlans.length,
      unit: mode === 'today' ? '分钟' : '个计划',
      icon: mode === 'today' ? Clock3 : Route,
      note: mode === 'today' ? '给重要的事，一点完整的时间' : '让每个目标都有清晰的方向',
    },
    {
      label: '已完成任务',
      value: done,
      unit: '个任务',
      icon: CheckCheck,
      note: `还有 ${allTasks.length - done} 项，慢慢来`,
    },
    {
      label: '累计签到',
      value: data.checkinDays.length,
      unit: '天',
      icon: Flame,
      note: '坚持本身，就是一件很棒的事',
    },
  ];
  function taskRow(t: Task, editable = false) {
    return (
      <div className="task-item" key={t.id}>
        <label className={t.done ? 'task-check completed' : 'task-check'}>
          <input
            type="checkbox"
            checked={t.done}
            disabled={busy}
            onChange={(e) => save({ action: 'task', id: t.id, done: e.target.checked })}
          />
          <span className="custom-checkbox">{t.done && <Check size={13} />}</span>
          <span className="task-title">{t.title}</span>
        </label>
        <div className="task-item-meta">
          {t.dueOn && (
            <span>
              <CalendarDays size={12} />
              {t.dueOn}
            </span>
          )}
          {t.priority === 'high' && <span className="priority-badge">优先</span>}
        </div>
        {editable && (
          <details className="task-edit">
            <summary aria-label="调整任务">
              <MoreHorizontal size={16} />
              <span className="sr-only">调整任务</span>
            </summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                save({
                  action: 'taskEdit',
                  id: t.id,
                  title: f.get('title'),
                  priority: f.get('priority'),
                  dueOn: f.get('dueOn') || null,
                });
              }}
            >
              <input
                aria-label="任务标题"
                name="title"
                defaultValue={t.title}
                required
                maxLength={160}
              />
              <input aria-label="任务日期" type="date" name="dueOn" defaultValue={t.dueOn || ''} />
              <select aria-label="优先级" name="priority" defaultValue={t.priority}>
                <option value="normal">普通</option>
                <option value="high">优先</option>
                <option value="low">稍后</option>
              </select>
              <Button disabled={busy}>保存任务调整</Button>
            </form>
          </details>
        )}
      </div>
    );
  }
  return (
    <div className="learning-space">
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <div className="overview-row">
        {summary.map(({ label, value, unit, icon: Icon, note }, i) => (
          <article className="stat-card" key={label}>
            <div className="stat-card-top">
              <span>{label}</span>
              <span className={`stat-icon stat-icon-${i}`}>
                <Icon size={18} />
              </span>
            </div>
            <p>
              <strong>{value}</strong>
              <span>{unit}</span>
            </p>
            <small>{note}</small>
          </article>
        ))}
      </div>
      {mode === 'today' ? (
        <div className="today-grid">
          <div className="today-main">
            <section className="daily-note">
              <div>
                <span className="eyebrow">SHOW UP FOR YOURSELF</span>
                <h2>今天，也值得被记住。</h2>
                <p>不论走了多远，来过就是一个好的开始。</p>
              </div>
              <Button disabled={busy || data.checked} onClick={() => save({ action: 'checkin' })}>
                {data.checked ? <Check size={16} /> : <Plus size={16} />}{' '}
                {data.checked ? '今日已签到' : '今日签到'}
              </Button>
              <span className="daily-note-leaf">
                <Leaf size={62} />
              </span>
            </section>
            <section className="content-card today-tasks">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">ONE SMALL STEP AT A TIME</p>
                  <h2>今天，先做这些</h2>
                </div>
                <Link href="/plans" className="text-action">
                  全部计划
                  <ArrowUpRight size={15} />
                </Link>
              </div>
              {pending.length ? (
                <div>{pending.slice(0, 6).map((t) => taskRow(t))}</div>
              ) : (
                <div className="small-empty">
                  <Flag size={26} />
                  <p>今天的清单，留给新的可能。</p>
                  <Link href="/plans" className="text-action">
                    创建第一个学习目标
                    <ArrowRight size={14} />
                  </Link>
                </div>
              )}
            </section>
            <section className="content-card" aria-label="最近七天专注">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">LITTLE BY LITTLE</p>
                  <h2>这周的专注足迹</h2>
                </div>
                <span className="chart-total">
                  {data.trend.reduce((s, t) => s + t.minutes, 0)}
                  <small>分钟 / 近七天</small>
                </span>
              </div>
              <div className="weekly-chart">
                {data.trend.map((t) => (
                  <div
                    className={t.day === data.day ? 'chart-day current' : 'chart-day'}
                    key={t.day}
                  >
                    <div className="chart-bar-area">
                      <span className="chart-tooltip">{t.minutes} 分钟</span>
                      <div
                        className="chart-bar"
                        style={{
                          height: `${Math.max(5, (t.minutes / Math.max(1, ...data.trend.map((v) => v.minutes))) * 105)}px`,
                        }}
                      />
                    </div>
                    <span>{t.day.slice(5)}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
          <aside className="today-aside">
            <FocusStation active={active} busy={busy} elapsed={elapsed} save={save} />
            <section className="quote-card">
              <span>“</span>
              <blockquote>
                不需要比别人更快，
                <br />
                只需要比昨天的自己，
                <br />
                再向前一点点。
              </blockquote>
              <small>A LITTLE BETTER, EVERY DAY.</small>
              <Leaf size={36} />
            </section>
            <Link href="/chat" className="companion-card">
              <div className="companion-avatars">
                <i>学</i>
                <i>习</i>
                <i>友</i>
              </div>
              <h3>去学习聊天室坐坐</h3>
              <p>分享收获，遇见同行的人。</p>
              <ArrowUpRight size={20} />
            </Link>
          </aside>
        </div>
      ) : (
        <>
          <div id="plan-import">
            <PlanImport />
          </div>
          <div className="plans-grid">
            <section className="plan-list">
              <div className="section-heading">
                <h2>
                  我的学习路径<span className="count-badge">{activePlans.length}</span>
                </h2>
                <label className="archive-toggle">
                  <input
                    type="checkbox"
                    checked={showArchived}
                    onChange={(e) => setShowArchived(e.target.checked)}
                  />
                  显示归档计划
                </label>
              </div>
              {data.plans
                .filter((p) => showArchived || p.status === 'active')
                .map((p, i) => (
                  <article className="plan-card" key={p.id}>
                    <div className="plan-card-heading">
                      <span className={`plan-symbol plan-symbol-${i % 3}`}>
                        <Route size={21} />
                      </span>
                      <div>
                        <span className="plan-status">
                          {p.status === 'archived' ? '已归档' : '进行中'}
                        </span>
                        <h2>
                          {p.title}
                          {p.status === 'archived' ? ' · 已归档' : ''}
                        </h2>
                      </div>
                      <details className="plan-edit">
                        <summary aria-label="编辑计划">
                          <MoreHorizontal size={21} />
                          <span className="sr-only">编辑计划</span>
                        </summary>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const f = new FormData(e.currentTarget);
                            save({
                              action: 'planEdit',
                              id: p.id,
                              title: f.get('title'),
                              description: f.get('description'),
                              status: f.get('status'),
                            });
                          }}
                        >
                          <label>
                            计划标题
                            <input name="title" defaultValue={p.title} required maxLength={120} />
                          </label>
                          <label>
                            说明
                            <textarea
                              name="description"
                              defaultValue={p.description}
                              maxLength={2000}
                            />
                          </label>
                          <label>
                            计划状态
                            <select name="status" defaultValue={p.status}>
                              <option value="active">进行中</option>
                              <option value="archived">归档</option>
                            </select>
                          </label>
                          <Button disabled={busy}>保存计划修改</Button>
                        </form>
                      </details>
                    </div>
                    {p.description && <p className="plan-description">{p.description}</p>}
                    <div className="plan-progress">
                      <span>学习进度</span>
                      <strong>
                        {Math.round(
                          (p.tasks.filter((t) => t.done).length / Math.max(1, p.tasks.length)) *
                            100,
                        )}
                        %
                      </strong>
                      <progress
                        aria-label={`${p.title}完成进度`}
                        max={Math.max(1, p.tasks.length)}
                        value={p.tasks.filter((t) => t.done).length}
                      />
                    </div>
                    <div className="plan-tasks">{p.tasks.map((t) => taskRow(t, true))}</div>
                    <div className="plan-card-footer">
                      <span>
                        {p.tasks.filter((t) => t.done).length} / {p.tasks.length} 已完成
                      </span>
                      <Link href={`/plans/${p.id}`} className="text-action">
                        <FileText size={14} />
                        {p.markdown ? '查看原始计划' : '查看计划'}
                        <ArrowUpRight size={14} />
                      </Link>
                    </div>
                  </article>
                ))}
              {!activePlans.length && !showArchived && (
                <div className="content-card small-empty">
                  <Route size={30} />
                  <h3>你的下一站，从一个小目标开始。</h3>
                  <p>导入已有计划，或在右侧写下想学的事。</p>
                </div>
              )}
            </section>
            <aside className="plan-create-aside">
              <form
                className="content-card create-plan-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const f = new FormData(form);
                  if (
                    await save({
                      action: 'plan',
                      title: f.get('title'),
                      tasks: String(f.get('tasks'))
                        .split('\n')
                        .map((t) => t.trim())
                        .filter(Boolean),
                    })
                  )
                    form.reset();
                }}
              >
                <div className="create-form-icon">
                  <Plus size={21} />
                </div>
                <p className="eyebrow">START SOMETHING GOOD</p>
                <h2>新建学习计划</h2>
                <p className="muted-copy">不用想得太完美，先写下第一步。</p>
                <label className="field-label">
                  计划名称
                  <input
                    name="title"
                    required
                    maxLength={120}
                    placeholder="例如：两周掌握 React 基础"
                  />
                </label>
                <label className="field-label">
                  任务（每行一项）
                  <textarea
                    name="tasks"
                    required
                    placeholder={'读懂组件与 props\n做一个小练习\n记录今天的收获'}
                  />
                </label>
                <Button disabled={busy}>
                  <Plus size={16} />
                  保存计划
                </Button>
              </form>
              <div className="plan-tip">
                <Leaf size={22} />
                <h3>小一点，更容易开始。</h3>
                <p>
                  把任务写成一次能完成的行动。
                  <br />
                  你会发现，开始没那么难。
                </p>
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
