import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { formatMoney, keepUnits } from '../domain/format';
import type { ItemView, OrderView } from '../domain/types';
import { assemble, spineOf } from '../scene/assembly';
import { fitCamera, frameOf, outline, pinOf, placeOf, project, viewOf } from '../scene/camera';
import { placeCallouts, type Box, type Placed } from '../scene/callouts';
import { markOf, readPart } from '../scene/catalog';
import type { SceneEngine } from '../scene/engine';
import { cancelFlight, showRow } from '../scene/flight';
import { connectScene } from '../scene/link';
import { partPicture, stillOf } from '../scene/pictures';

const FLOOR_HEIGHT = 0.1;
const MAX_NOTES = 3;

/** Что подписать прямо на схеме: чего не хватает, что уточнить и что ещё едет. */
function noteOf(item: ItemView): { text: string; quiet: boolean } | null {
  switch (item.state) {
    case 'searching':
    case 'unavailable':
      return { text: 'Предложения пока нет', quiet: false };
    case 'excluded':
      return { text: 'Не вошёл в заказ', quiet: true };
    case 'packed':
      return { text: 'Ждёт отгрузки', quiet: true };
    default:
      return item.hint ? { text: item.hint, quiet: false } : null;
  }
}

const rank = ({ item, note }: { item: ItemView; note: { quiet: boolean } }) => (note.quiet ? 2 : item.offer ? 1 : 0);

/**
 * Заявка в виде трубопровода. Детали, их размеры и порядок сборки выводятся из названий, поэтому схема
 * строится для любого списка. Пока идёт подбор, детали лежат порознь, после оплаты линия собирается.
 */
export function Scene({ view, stills }: { view: OrderView; stills: boolean }) {
  const { stage, items } = view;
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<SceneEngine | null>(null);
  const tip = useRef<HTMLParagraphElement>(null);
  const pins = useRef(new Map<number, SVGGElement>());
  const labels = useRef(new Map<number, HTMLLIElement>());
  const placed = useRef(new Map<number, Placed>());
  /** Ширина сцены: читать её у страницы на каждом кадре дорого. */
  const span = useRef(0);
  const [ready, setReady] = useState(false);
  /** Без готового кадра детали ложатся на пустой пол. Подписывать их рано, пока они не на местах. */
  const [landed, setLanded] = useState(stills);
  /** Браузер не смог запустить трёхмерную сцену: тогда схема складывается из готовых картинок. */
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pointed, setPointed] = useState<number | null>(null);

  const excluded = items.filter((item) => item.state === 'excluded').map((item) => item.id).join();
  const names = JSON.stringify(items.map((item) => [item.id, item.clientName]));
  const assembly = useMemo(() => {
    const aside = new Set(excluded.split(',').filter(Boolean).map(Number));
    return assemble((JSON.parse(names) as [number, string][]).map(([id, name]) => readPart(id, name)), aside);
  }, [names, excluded]);

  /** Левое поле кадра: схема отступает, пока не освободит место заголовку и кнопкам. */
  const [margin, setMargin] = useState({ key: '', left: 0 });
  const frameKey = `${names} ${stage}`;
  const left = margin.key === frameKey ? margin.left : frameOf(stage).left;

  /** Кадр в покое. По нему расставлены подписи, и он же показан, пока трёхмерная сцена не загрузилась. */
  const restWith = useMemo(() => (space: number) => {
    const stateOf = (id: number) => items.find((item) => item.id === id)!.state;
    const { azimuth, elevation } = viewOf(stage);
    const camera = fitCamera(outline(assembly, stage, stateOf, FLOOR_HEIGHT), azimuth, elevation, { ...frameOf(stage), left: space });
    const dots = assembly.pieces.flatMap((piece) => {
      const place = placeOf(piece, stage, stateOf(piece.id));
      const at = (x: number, y: number, h = 0) => project(camera, [x - piece.x + place.x, FLOOR_HEIGHT + place.lift + h, -(y - piece.y + place.y)]);
      return spineOf(piece).map(([x, y, radius]) => {
        const [px, py] = at(x, y);
        return { id: piece.id, x: px, y: py, radius: Math.abs(at(x, y, radius * 1.25)[1] - py) };
      });
    });
    const pins = new Map(
      assembly.pieces.map((piece) => {
        const place = placeOf(piece, stage, stateOf(piece.id));
        const [x, y] = pinOf(piece);
        return [piece.id, project(camera, [x - piece.x + place.x, FLOOR_HEIGHT + place.lift, -(y - piece.y + place.y)])] as const;
      }),
    );
    return { dots, pins };
    // Состояния позиций целиком определяются заявкой и её состоянием.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assembly, stage]);
  const rest = useMemo(() => restWith(left), [restWith, left]);
  const latest = useRef({ rest, pointed });
  latest.current = { rest, pointed };

  const notes = items
    .flatMap((item) => {
      const note = noteOf(item);
      return note ? [{ item, note }] : [];
    })
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, MAX_NOTES);
  const noteIds = notes.map(({ item }) => item.id).join();

  /** Двигает выноски и подсказку вслед за деталями. Вызывается движком на каждом кадре, мимо React. */
  const follow = useRef(() => {});
  follow.current = () => {
    const [width, height] = [span.current, span.current / 1.845];
    for (const [id, group] of pins.current) {
      const spot = engine.current?.spot(id) ?? latest.current.rest.pins.get(id);
      const label = placed.current.get(id);
      if (!spot || !label) continue;
      const [x, y] = [spot[0] * width, spot[1] * height];
      group.firstElementChild!.setAttribute('transform', `translate(${x} ${y})`);
      const line = group.lastElementChild!;
      line.setAttribute('x1', String(x));
      line.setAttribute('y1', String(y));
      line.setAttribute('x2', String(label.anchor[0]));
      line.setAttribute('y2', String(label.anchor[1]));
    }
    const id = latest.current.pointed;
    const extent = id === null ? null : engine.current?.extent(id);
    if (tip.current && extent) {
      const x = Math.min(width - 130, Math.max(130, ((extent.left + extent.right) / 2) * width));
      tip.current.style.transform = `translate(${x}px, ${extent.top * height}px) translate(-50%, calc(-100% - 14px))`;
    }
  };

  /** Подписи измеряем после вёрстки: длина названия заранее неизвестна. */
  useLayoutEffect(() => {
    const box = wrap.current;
    if (!box) return;
    const layout = () => {
      // На узком экране текст стоит над схемой, а подписи списком под ней: расставлять нечего.
      if (window.matchMedia('(max-width: 1180px)').matches) return setMargin({ key: '', left: 0 });
      const [width, height] = [span.current, span.current / 1.845];
      const origin = box.getBoundingClientRect();
      const linesOf = (selector: string) => [...document.querySelectorAll(selector)].flatMap((element): Box[] => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const lines = element.matches('button, .turn, .notice') ? [element.getBoundingClientRect()] : [...range.getClientRects()];
        return lines.map((line) => ({ left: line.left - origin.left, top: line.top - origin.top, right: line.right - origin.left, bottom: line.bottom - origin.top }));
      });
      const texts = linesOf('.status-text > *, .decide > .next, .decide button');
      const clear = (space: number) =>
        restWith(space).dots.every(({ x, y, radius }) =>
          texts.every((text) => {
            const dx = Math.max(text.left - x * width, 0, x * width - text.right);
            const dy = Math.max(text.top - y * height, 0, y * height - text.bottom);
            return Math.hypot(dx, dy) > radius * height + 4;
          }),
        );
      const own = frameOf(stage).left;
      const free = [own, 0.08, 0.13, 0.18, 0.23, 0.28, 0.34].filter((space) => space >= own).find(clear) ?? own;
      if (free !== left) return setMargin({ key: frameKey, left: free });
      const list = [...labels.current].filter(([id]) => rest.pins.has(id));
      const spots = placeCallouts(
        list.map(([id, element]) => {
          const [x, y] = rest.pins.get(id)!;
          return { pin: [x * width, y * height], width: element.offsetWidth, height: element.offsetHeight, own: id };
        }),
        rest.dots.map((dot) => ({ id: dot.id, x: dot.x * width, y: dot.y * height, radius: dot.radius * height })),
        { left: 0, top: 0, right: width - 16, bottom: height + 4 },
        [...texts, ...linesOf('.topbar-company, .scene-hint')],
      );
      placed.current = new Map(list.map(([id], i) => [id, spots[i]]));
      list.forEach(([, element], i) => {
        element.style.setProperty('--left', `${spots[i].left}px`);
        element.style.setProperty('--top', `${spots[i].top}px`);
        element.classList.toggle('is-flipped', spots[i].flip);
      });
      follow.current();
    };
    span.current = box.clientWidth;
    layout();
    const observer = new ResizeObserver(() => {
      if (span.current === box.clientWidth) return;
      span.current = box.clientWidth;
      layout();
    });
    observer.observe(box);
    // Со своим шрифтом подписи другой ширины, а загружается он уже после первого показа.
    document.fonts?.addEventListener('loadingdone', layout);
    return () => {
      observer.disconnect();
      document.fonts?.removeEventListener('loadingdone', layout);
    };
    // Остальное выводится из этих значений.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rest, noteIds]);

  const input = {
    assembly,
    stage,
    left,
    items: items.map((item) => ({ id: item.id, state: item.state, painted: item.offer !== null, label: markOf(item.offer?.name ?? item.clientName) })),
  };
  const shown = useRef(input);
  shown.current = input;

  /** Трёхмерная сцена грузится отдельно и после первого кадра: текст и готовая картинка её не ждут. */
  useEffect(() => {
    const element = canvas.current;
    const box = wrap.current;
    if (!element || !box) return;
    let gone = false;
    const cleanup: (() => void)[] = [];
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const start = async () => {
      const [{ SceneEngine }] = await Promise.all([import('../scene/engine'), document.fonts?.load("650 60px 'Sofia Sans Variable'", 'ПВХ DN110 SN4')]);
      if (gone) return;
      const live = new SceneEngine(element, { calm });
      engine.current = live;
      cleanup.push(() => {
        engine.current = null;
        live.dispose();
      });
      live.onFrame = () => follow.current();
      live.arriving = !stills;
      const resize = () => live.resize(box.clientWidth, box.clientWidth / 1.845, Math.min(2, window.devicePixelRatio));
      resize();
      const size = new ResizeObserver(resize);
      size.observe(box);
      const sight = new IntersectionObserver(([entry]) => live.setVisible(entry.isIntersecting));
      sight.observe(box);
      // Видеокарта может отобрать сцену (сон, нехватка памяти). Пока её нет, показываем картинки, потом строим заново.
      const lost = (event: Event) => {
        event.preventDefault();
        setReady(false);
        setFailed(true);
      };
      const restored = () => setAttempt((count) => count + 1);
      element.addEventListener('webglcontextlost', lost);
      element.addEventListener('webglcontextrestored', restored);
      cleanup.push(() => {
        size.disconnect();
        sight.disconnect();
        element.removeEventListener('webglcontextlost', lost);
        element.removeEventListener('webglcontextrestored', restored);
      });
      live.onReady = () => {
        setFailed(false);
        setReady(true);
        if (stills) return live.greet();
        const flight = window.setTimeout(() => setLanded(true), calm ? 0 : 500 + shown.current.assembly.pieces.length * 45);
        cleanup.push(() => window.clearTimeout(flight));
      };
      // Отдельной задачей: на слабом телефоне подготовка сцены не должна держать страницу одним куском.
      const pause = () => new Promise<void>((resolve) => void window.setTimeout(resolve));
      const { assembly: first } = shown.current;
      await pause();
      await live.prepare(first.pieces, pause);
      if (gone) return;
      // Пока готовились, могли открыть другую заявку: её деталям чужие формы не подходят.
      if (shown.current.assembly !== first) live.forget();
      live.show(shown.current);
    };

    const timer = window.setTimeout(() => start().catch(() => !gone && setFailed(true)), 60);
    return () => {
      gone = true;
      window.clearTimeout(timer);
      cleanup.reverse().forEach((stop) => stop());
    };
    // Движок создаётся один раз, новые данные приходят через show.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  useEffect(() => cancelFlight, [names, stage]);

  useEffect(() => {
    if (engine.current && ready) engine.current.show(shown.current);
    setPointed(null);
  }, [assembly, stage, names, ready, left]);

  useEffect(() => {
    engine.current?.point(pointed);
    follow.current();
  }, [pointed]);

  useEffect(
    () =>
      connectScene({
        boxOf: (id) => {
          const box = wrap.current?.getBoundingClientRect();
          const extent = engine.current?.extent(id);
          if (!box || !extent) return null;
          const height = box.width / 1.845;
          return { left: box.left + extent.left * box.width, right: box.left + extent.right * box.width, top: box.top + extent.top * height, bottom: box.top + extent.bottom * height };
        },
        hide: (id, hidden) => engine.current?.hide(id, hidden),
        flash: (id) => engine.current?.bounce(id),
      }),
    [],
  );

  /** Подписи расставлены под исходный ракурс, поэтому на время поворота гаснут. */
  const turning = (on: boolean) => wrap.current?.parentElement?.classList.toggle('is-turning', on);
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    press.current = { x: event.clientX, y: event.clientY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent) => {
    const live = engine.current;
    if (!live) return;
    const from = press.current;
    if (from) {
      const [dx, dy] = [event.clientX - from.x, event.clientY - from.y];
      if (!from.moved && Math.hypot(dx, dy) < 6) return;
      from.moved = true;
      turning(true);
      setPointed(null);
      live.drag(dx, event.pointerType === 'mouse' ? dy : 0);
      press.current = { x: event.clientX, y: event.clientY, moved: true };
      return;
    }
    if (event.pointerType !== 'mouse') return;
    const box = event.currentTarget.getBoundingClientRect();
    live.lean(((event.clientX - box.left) / box.width) * 2 - 1, ((event.clientY - box.top) / box.height) * 2 - 1);
    setPointed(live.pick(event.clientX, event.clientY));
  };
  const onPointerUp = (event: PointerEvent) => {
    const live = engine.current;
    const from = press.current;
    press.current = null;
    if (!live || !from) return;
    if (from.moved) return onPointerCancel();
    const id = live.pick(event.clientX, event.clientY);
    if (id !== null) showRow(id);
  };
  const onPointerLeave = () => {
    if (press.current) return;
    setPointed(null);
    engine.current?.lean(0, 0);
  };
  function onPointerCancel() {
    press.current = null;
    turning(false);
    engine.current?.release();
  }

  const active = pointed === null ? undefined : items.find((item) => item.id === pointed);
  const still = stills ? stillOf(stage) : null;
  const bare = !still && !failed && !landed;

  return (
    <div className="scene-wrap" id="scene">
      <div
        className={`scene${ready ? ' is-ready' : ''}${bare ? ' is-bare' : ''}`}
        style={{ '--land': `${0.3 + assembly.pieces.length * 0.045}s` } as CSSProperties}
      >
        <div className="scene-stage" ref={wrap} aria-hidden="true">
          {still && <img className="scene-still" src={still} alt="" decoding="sync" />}
          {!still && failed &&
            assembly.pieces.map((piece) => {
              const dots = rest.dots.filter((dot) => dot.id === piece.id);
              const left = Math.min(...dots.map((dot) => dot.x - dot.radius / 1.845));
              const right = Math.max(...dots.map((dot) => dot.x + dot.radius / 1.845));
              const top = Math.min(...dots.map((dot) => dot.y - dot.radius));
              const bottom = Math.max(...dots.map((dot) => dot.y + dot.radius));
              const item = items.find((candidate) => candidate.id === piece.id)!;
              // Стояк снят лёжа, поэтому картинку поворачиваем раструбом к зрителю.
              const upright = piece.part.kind === 'pipe' && Math.abs(Math.sin(piece.heading)) > 0.9;
              const turn = upright ? `rotate(94deg) scale(${(bottom - top) / (right - left) / 1.845})` : undefined;
              return (
                <img
                  key={piece.id}
                  className="scene-part"
                  src={partPicture(piece.part, item.offer === null)}
                  alt=""
                  style={{ left: `${left * 100}%`, top: `${top * 100}%`, width: `${(right - left) * 100}%`, height: `${(bottom - top) * 100}%`, transform: turn }}
                />
              );
            })}
          <canvas
            ref={canvas}
            className={active ? 'is-pointing' : undefined}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerLeave}
            onPointerCancel={onPointerCancel}
          />
          <svg className="leaders" key={`${names} ${stage}`}>
            {notes.map(({ item, note }) => (
              <g
                key={item.id}
                className={note.quiet ? 'is-quiet' : undefined}
                ref={(element) => {
                  if (element) pins.current.set(item.id, element);
                  return () => void pins.current.delete(item.id);
                }}
              >
                <circle r="5" />
                <line />
              </g>
            ))}
          </svg>
          {active && (
            <p className="tip" ref={tip}>
              <b>{keepUnits(active.clientName)}</b>
              {active.quantity}&nbsp;{active.unit}
              {active.offer && <> на {formatMoney(active.offer.lineTotal)}</>}
            </p>
          )}
        </div>
        {notes.length > 0 && (
          <ul className={`notes notes-${stage}`} aria-label="Позиции, на которые стоит посмотреть" key={`${names} ${stage}`}>
            {notes.map(({ item, note }) => (
              <li
                key={item.id}
                className={`note${note.quiet ? ' is-quiet' : ''}`}
                ref={(element) => {
                  if (element) labels.current.set(item.id, element);
                  return () => void labels.current.delete(item.id);
                }}
              >
                <button type="button" onClick={() => showRow(item.id)}>
                  <b>
                    {keepUnits(item.clientName)}, {item.quantity}&nbsp;{item.unit}
                  </b>
                  <span>{note.text}</span>
                  <span className="note-more">Показать строку {item.id}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="scene-hint">
          <span className="scene-turn">Схему можно повернуть. Нажмите на деталь, чтобы найти её в&nbsp;списке.</span>
          {assembly.hidden > 0 && <> На схеме первые {assembly.pieces.length}&nbsp;позиций, остальные в&nbsp;списке.</>}
        </p>
      </div>
    </div>
  );
}
