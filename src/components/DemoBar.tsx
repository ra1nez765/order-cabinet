import { STAGE_INFO } from '../domain/stages';
import { STAGES, type Stage } from '../domain/types';

interface Props {
  stage: Stage;
  onChange: (stage: Stage) => void;
}

/** Панель для проверяющего. В настоящем кабинете её нет. */
export function DemoBar({ stage, onChange }: Props) {
  const at = STAGES.indexOf(stage);
  return (
    <aside className="demo" aria-label="Демонстрация состояний">
      <span className="demo-title">Демо: состояние заявки</span>
      <div className="demo-buttons">
        {STAGES.map((item) => (
          <button key={item} type="button" aria-pressed={item === stage} onClick={() => onChange(item)}>
            {STAGE_INFO[item].label}
          </button>
        ))}
      </div>
      <button type="button" className="demo-step" aria-label="Предыдущее состояние" disabled={at === 0} onClick={() => onChange(STAGES[at - 1])} />
      <select
        className="demo-select demo-stage"
        aria-label="Состояние заявки"
        value={stage}
        onChange={(event) => onChange(event.target.value as Stage)}
      >
        {STAGES.map((item, index) => (
          <option key={item} value={item}>
            {index + 1}. {STAGE_INFO[item].label}
          </option>
        ))}
      </select>
      <button type="button" className="demo-step demo-next" aria-label="Следующее состояние" disabled={at === STAGES.length - 1} onClick={() => onChange(STAGES[at + 1])} />
    </aside>
  );
}
