import { useRef, useState, type ChangeEvent } from 'react';
import { Download, RotateCcw, Sparkles, Upload } from 'lucide-react';
import { AI_LOCAL_DAILY_LIMIT, AI_USAGE_KEY } from '../ai/client';
import { clearAiSettings, type AiSettings } from '../ai/settings';
import type { MindFitData } from '../types/mindfit';
import { getKstToday } from '../utils/date';

interface SettingsViewProps {
  data: MindFitData;
  onImportJson: (jsonText: string) => { ok: boolean; message: string };
  onResetAll: () => void;
  aiSettings: AiSettings;
  onChangeAiSettings: (next: AiSettings) => void;
}

export function SettingsView({ data, onImportJson, onResetAll, aiSettings, onChangeAiSettings }: SettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [showCode, setShowCode] = useState(false);

  const handleExport = () => {
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mindfit-backup-${getKstToday()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setStatusMessage({ ok: true, text: '현재 브라우저의 데이터를 JSON 파일로 내보냈어요.' });
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = onImportJson(text);
      setStatusMessage({ ok: result.ok, text: result.message });
    } catch {
      setStatusMessage({ ok: false, text: '파일을 읽는 중 오류가 발생했어요.' });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <section className="dump-section" aria-labelledby="settings-heading">
      <div className="page-header">
        <div>
          <p className="page-eyebrow">Settings</p>
          <h1 id="settings-heading" className="page-title">
            데이터 및 저장 안내
          </h1>
          <p className="page-subtitle">
            MindFit의 데이터 저장 방식과 백업·복원 기능을 관리합니다.
          </p>
        </div>
      </div>

      <div className="card-box dump-section gap-12">
        <h2 className="section-heading mb-0">
          저장 위치 및 보안 안내
        </h2>
        <ul className="info-list">
          <li>
            모든 할 일, 작은 행동 단계, 실행 기록은 현재 사용 중인 브라우저의{' '}
            <code className="inline-code">localStorage</code>에만 저장됩니다.
          </li>
          <li>
            별도의 서버나 계정을 사용하지 않으므로, 다른 기기나 다른 브라우저와는 자동으로 공유되지 않습니다.
          </li>
          <li>
            실제 업무에 활용하실 경우 민감한 고객 정보, 개인식별정보, 회사 기밀·비밀유지 대상 정보는 입력하지 않도록 유의해 주세요.
          </li>
        </ul>
      </div>

      {statusMessage && (
        <div className={`alert-box ${statusMessage.ok ? 'accent' : 'warn'}`}>
          {statusMessage.text}
        </div>
      )}

      <div className="card-box dump-section gap-14">
        <h2 className="section-heading mb-0">
          JSON 백업 내보내기 및 복원
        </h2>
        <p className="text-sm-muted">
          현재 저장된 할 일 {data.tasks.length}개 · 실행 기록 {data.logs.length}건을 파일로 저장하거나 복원할 수 있습니다.
        </p>

        <div className="meta-row">
          <button type="button" className="btn btn-primary" onClick={handleExport}>
            <Download size={15} />
            JSON 데이터 내보내기
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={15} />
            JSON 백업 복원하기
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden-input"
            aria-label="JSON 백업 파일 선택"
            onChange={handleFileChange}
          />
        </div>
      </div>

      <div className="card-box dump-section gap-12">
        <h2 className="section-heading mb-0">
          <Sparkles size={15} aria-hidden="true" /> AI 기능 (실습용·선택)
        </h2>
        <p className="text-sm-muted">
          AI 할 일 정리, AI 실행 코치, AI 인사이트 해석을 사용할 수 있어요. 켜지 않으면 아무 데이터도 전송되지 않고,
          기존 기능은 AI 없이 그대로 동작해요. API Key는 서버에만 있고 이 브라우저에는 저장되지 않아요.
        </p>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={aiSettings.enabled}
            onChange={(e) => onChangeAiSettings({ ...aiSettings, enabled: e.target.checked })}
          />
          AI 기능 사용
        </label>
        <div className="field-block">
          <label className="field-label" htmlFor="ai-access-code">
            접근 코드 (서버에 설정된 코드와 일치해야 해요)
          </label>
          <div className="dump-quick-form">
            <input
              id="ai-access-code"
              type={showCode ? 'text' : 'password'}
              className="input"
              autoComplete="off"
              value={aiSettings.accessCode}
              onChange={(e) => onChangeAiSettings({ ...aiSettings, accessCode: e.target.value })}
            />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowCode((v) => !v)}>
              {showCode ? '숨기기' : '보기'}
            </button>
          </div>
        </div>
        <ul className="info-list">
          <li>AI 버튼을 직접 눌렀을 때만 호출하며, 자동 반복 호출이나 재시도는 하지 않아요.</li>
          <li>
            전송 내용: 정리 기능은 입력한 글, 코치는 상위 과제 최대 5개의 제목·속성·현재 상태·패턴 요약, 해석은 계산된
            통계 요약이에요. 메모, 링크, 원본 실행 기록은 보내지 않아요.
          </li>
          <li>
            이 브라우저에서 하루 최대 {AI_LOCAL_DAILY_LIMIT}회, 같은 기능은 5초 간격으로 호출할 수 있어요. 서버에서도 호출을 제한해요.
          </li>
          <li>접근 코드는 JSON 백업에 포함되지 않아요.</li>
        </ul>
        <div>
          <button
            type="button"
            className="btn btn-danger-ghost btn-sm"
            onClick={() => {
              clearAiSettings();
              try {
                window.localStorage.removeItem(AI_USAGE_KEY);
              } catch {
                // 무시
              }
              onChangeAiSettings({ enabled: false, accessCode: '' });
              setStatusMessage({ ok: true, text: 'AI 설정과 접근 코드를 이 브라우저에서 지웠어요.' });
            }}
          >
            AI 설정 지우기
          </button>
        </div>
      </div>

      <div className="card-box dump-section gap-12">
        <h2 className="section-heading mb-0">
          데이터 초기화
        </h2>
        <p className="text-sm-muted">
          이 브라우저에 저장된 모든 할 일과 실행 기록을 비우고 처음 상태로 되돌립니다.
        </p>

        {!confirmReset ? (
          <div>
            <button
              type="button"
              className="btn btn-danger-ghost"
              onClick={() => setConfirmReset(true)}
            >
              <RotateCcw size={14} />
              모든 데이터 초기화
            </button>
          </div>
        ) : (
          <div className="meta-row">
            <button
              type="button"
              className="btn btn-danger-ghost btn-danger-confirm"
              onClick={() => {
                onResetAll();
                setConfirmReset(false);
                setStatusMessage({ ok: true, text: '모든 데이터를 초기화했습니다.' });
              }}
            >
              정말 모두 삭제하기
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setConfirmReset(false)}
            >
              취소
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
