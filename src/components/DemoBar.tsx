import { STAGE_INFO } from '../domain/stages';
import { STAGES, type Stage } from '../domain/types';

interface Props {
  stage: Stage;
  onChange: (stage: Stage) => void;
}

/** Панель для проверяющего. В настоящем кабинете её нет. */
export function DemoBar({ stage, onChange }: Props) {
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
    </aside>
  );
}
