import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Save,
  X,
  SlidersHorizontal,
} from 'lucide-react';
import {
  AnamneseQuestionConfig,
  AnamneseTemplate,
  AuthSession,
  DEFAULT_ANAMNESE_QUESTIONS,
  QuestionScope,
  QuestionSectionKey,
  QuestionType,
  RGPD_CONSENT_TEXT,
} from '../types';

interface QuestionTemplateEditorModalProps {
  session: AuthSession;
  template: AnamneseTemplate;
  onSave: (updated: AnamneseTemplate) => Promise<void>;
  onClose: () => void;
}

export const QuestionTemplateEditorModal: React.FC<
  QuestionTemplateEditorModalProps
> = ({ session, template, onSave, onClose }) => {
  const [questions, setQuestions] = useState<AnamneseQuestionConfig[]>(() =>
    JSON.parse(JSON.stringify(template.questions))
  );
  const [consentText, setConsentText] = useState<string>(
    template.consentText || RGPD_CONSENT_TEXT
  );
  const [activeTab, setActiveTab] = useState<QuestionSectionKey>(() =>
    session.role === 'gestor_barber'
      ? 'barber'
      : session.role === 'gestor_beauty'
      ? 'beauty'
      : 'general'
  );

  // Formulário de nova questão
  const [newLabel, setNewLabel] = useState('');
  const [newType, setNewType] = useState<QuestionType>('yes_no_detail');
  const [newScope, setNewScope] = useState<QuestionScope>('both');
  const [newPlaceholder, setNewPlaceholder] = useState('Especifique se Sim...');

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');

  const updateQuestion = (
    id: string,
    patch: Partial<AnamneseQuestionConfig>
  ) => {
    setQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, ...patch } : q))
    );
  };

  const removeQuestion = (id: string) => {
    setQuestions((prev) => prev.filter((q) => q.id !== id));
  };

  const moveQuestion = (id: string, dir: -1 | 1) => {
    setQuestions((prev) => {
      const sectionItems = prev.filter((q) => q.section === activeTab);
      const posInSection = sectionItems.findIndex((q) => q.id === id);
      const targetPos = posInSection + dir;
      if (posInSection < 0 || targetPos < 0 || targetPos >= sectionItems.length) {
        return prev;
      }
      const idA = sectionItems[posInSection].id;
      const idB = sectionItems[targetPos].id;
      const idxA = prev.findIndex((q) => q.id === idA);
      const idxB = prev.findIndex((q) => q.id === idB);
      const next = [...prev];
      const tmp = next[idxA];
      next[idxA] = next[idxB];
      next[idxB] = tmp;
      return next;
    });
  };

  const handleAddQuestion = () => {
    if (!newLabel.trim()) return;
    const resolvedScope: QuestionScope =
      activeTab === 'barber'
        ? 'barber'
        : activeTab === 'beauty'
        ? 'beauty'
        : newScope;

    const created: AnamneseQuestionConfig = {
      id: `custom_${Date.now().toString(36)}`,
      section: activeTab,
      scope: resolvedScope,
      type: newType,
      label: newLabel.trim(),
      ...(newType !== 'yes_no' && newPlaceholder.trim()
        ? { detailPlaceholder: newPlaceholder.trim() }
        : {}),
      enabled: true,
    };

    setQuestions((prev) => [...prev, created]);
    setNewLabel('');
  };

  const handleRestoreDefaults = () => {
    if (
      !window.confirm(
        'Deseja repor as questões originais padrão da Almare? As questões personalizadas serão substituídas pelo modelo base.'
      )
    ) {
      return;
    }
    setQuestions(JSON.parse(JSON.stringify(DEFAULT_ANAMNESE_QUESTIONS)));
    setConsentText(RGPD_CONSENT_TEXT);
  };

  const handleSaveAll = async () => {
    const valid = questions.filter((q) => q.label.trim().length > 0);
    if (valid.length === 0) {
      setFeedback('Adicione pelo menos 1 questão ativa.');
      return;
    }
    if (consentText.trim().length < 20) {
      setFeedback('O texto de consentimento RGPD deve ter pelo menos 20 caracteres.');
      return;
    }

    setSaving(true);
    setFeedback('');
    try {
      await onSave({
        questions: valid.map((q) => ({ ...q, label: q.label.trim() })),
        consentText: consentText.trim(),
        updatedAt: new Date().toISOString(),
        updatedBy: session.displayName,
      });
      onClose();
    } catch (err: unknown) {
      setFeedback(
        err instanceof Error
          ? err.message
          : 'Erro ao guardar questões na nuvem.'
      );
    } finally {
      setSaving(false);
    }
  };

  const tabQuestions = questions.filter((q) => q.section === activeTab);

  return (
    <div className="modal-backdrop" onClick={() => !saving && onClose()}>
      <div
        className="detail-modal editor-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="detail-modal-header">
          <div>
            <span className="eyebrow">
              <SlidersHorizontal
                size={13}
                style={{ verticalAlign: 'middle', marginRight: 5 }}
              />
              CONFIGURAÇÃO DO GESTOR • MODELO DA FICHA
            </span>
            <h2>Editar Questões da Ficha de Anamnese</h2>
            <p>
              Altere o texto das perguntas, ative/desative, reordene ou crie novas questões (Sim/Não, Sim/Não + Detalhe ou Texto livre).
            </p>
          </div>
          <button
            type="button"
            className="close-x-btn"
            onClick={onClose}
            disabled={saving}
          >
            <X size={20} />
          </button>
        </div>

        <div className="detail-modal-body">
          {/* Tabs das Secções */}
          <div className="filter-pills" style={{ marginBottom: 14 }}>
            <button
              type="button"
              className={`filter-pill ${activeTab === 'general' ? 'active' : ''}`}
              onClick={() => setActiveTab('general')}
            >
              2. Saúde Geral ({questions.filter((q) => q.section === 'general').length})
            </button>
            <button
              type="button"
              className={`filter-pill ${activeTab === 'barber' ? 'active' : ''}`}
              onClick={() => setActiveTab('barber')}
            >
              3. Barbearia ({questions.filter((q) => q.section === 'barber').length})
            </button>
            <button
              type="button"
              className={`filter-pill ${activeTab === 'beauty' ? 'active' : ''}`}
              onClick={() => setActiveTab('beauty')}
            >
              4. Estética / Head Spa ({questions.filter((q) => q.section === 'beauty').length})
            </button>
          </div>

          {/* Lista Editável de Questões da Secção */}
          <div className="editor-q-list">
            {tabQuestions.map((q, idx) => (
              <div
                key={q.id}
                className={`editor-q-item ${!q.enabled ? 'disabled' : ''}`}
              >
                <div className="editor-q-top">
                  <label className="editor-enable-toggle">
                    <input
                      type="checkbox"
                      checked={q.enabled}
                      onChange={(e) =>
                        updateQuestion(q.id, { enabled: e.target.checked })
                      }
                    />
                    <span>{q.enabled ? 'Ativa' : 'Oculta'}</span>
                  </label>

                  <div className="editor-q-controls">
                    <select
                      className="mini-select"
                      value={q.type}
                      onChange={(e) =>
                        updateQuestion(q.id, {
                          type: e.target.value as QuestionType,
                        })
                      }
                    >
                      <option value="yes_no">Sim / Não</option>
                      <option value="yes_no_detail">Sim / Não + Detalhe</option>
                      <option value="text">Texto Livre</option>
                    </select>

                    {activeTab === 'general' && (
                      <select
                        className="mini-select"
                        value={q.scope}
                        onChange={(e) =>
                          updateQuestion(q.id, {
                            scope: e.target.value as QuestionScope,
                          })
                        }
                      >
                        <option value="both">Barber + Estética</option>
                        <option value="beauty">Só Estética</option>
                        <option value="barber">Só Barbearia</option>
                      </select>
                    )}

                    <button
                      type="button"
                      className="mini-icon-btn"
                      onClick={() => moveQuestion(q.id, -1)}
                      disabled={idx === 0}
                      title="Mover para cima"
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="mini-icon-btn"
                      onClick={() => moveQuestion(q.id, 1)}
                      disabled={idx === tabQuestions.length - 1}
                      title="Mover para baixo"
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      className="mini-icon-btn danger"
                      onClick={() => removeQuestion(q.id)}
                      title="Remover questão"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  className="form-input"
                  value={q.label}
                  onChange={(e) =>
                    updateQuestion(q.id, { label: e.target.value })
                  }
                  placeholder="Texto da pergunta..."
                />

                {q.type !== 'yes_no' && (
                  <input
                    type="text"
                    className="form-input"
                    style={{ marginTop: 6, fontSize: 12 }}
                    value={q.detailPlaceholder || ''}
                    onChange={(e) =>
                      updateQuestion(q.id, { detailPlaceholder: e.target.value })
                    }
                    placeholder={
                      q.type === 'yes_no_detail'
                        ? 'Texto de ajuda quando responde SIM (ex: Quais alergias?)'
                        : 'Texto de ajuda da caixa de texto...'
                    }
                  />
                )}
              </div>
            ))}
          </div>

          {/* Adicionar Nova Questão nesta Secção */}
          <div className="add-question-box">
            <h4>+ Adicionar Nova Questão nesta Secção</h4>
            <div className="grid-2">
              <div className="field">
                <label>Pergunta *</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Escreva a nova pergunta..."
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Tipo de Resposta</label>
                <select
                  className="form-input"
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as QuestionType)}
                >
                  <option value="yes_no_detail">Sim / Não + Detalhe se Sim</option>
                  <option value="yes_no">Sim / Não (simples)</option>
                  <option value="text">Texto Livre</option>
                </select>
              </div>
            </div>

            <div className="grid-2" style={{ marginTop: 8 }}>
              {newType !== 'yes_no' && (
                <div className="field">
                  <label>Placeholder / Pergunta de detalhe (opcional)</label>
                  <input
                    type="text"
                    className="form-input"
                    value={newPlaceholder}
                    onChange={(e) => setNewPlaceholder(e.target.value)}
                    placeholder="Ex: Quais? / Quando?"
                  />
                </div>
              )}

              {activeTab === 'general' && (
                <div className="field">
                  <label>Mostrar em</label>
                  <select
                    className="form-input"
                    value={newScope}
                    onChange={(e) => setNewScope(e.target.value as QuestionScope)}
                  >
                    <option value="both">Ambos (Barbearia + Estética)</option>
                    <option value="beauty">Apenas Estética / Head Spa</option>
                    <option value="barber">Apenas Barbearia</option>
                  </select>
                </div>
              )}
            </div>

            <button
              type="button"
              className="icon-btn"
              style={{ marginTop: 10, borderColor: '#D4AF37', color: '#D4AF37' }}
              onClick={handleAddQuestion}
            >
              <Plus size={15} /> Adicionar Questão à Lista
            </button>
          </div>

          {/* Texto de Consentimento RGPD */}
          <div className="add-question-box" style={{ marginTop: 16 }}>
            <h4>5. Texto de Consentimento RGPD</h4>
            <textarea
              className="form-input"
              rows={3}
              value={consentText}
              onChange={(e) => setConsentText(e.target.value)}
            />
          </div>

          {feedback && (
            <div className="form-error-banner" style={{ marginTop: 12 }}>
              ⚠️ {feedback}
            </div>
          )}
        </div>

        <div className="detail-modal-footer" style={{ justifyContent: 'space-between' }}>
          <button
            type="button"
            className="icon-btn"
            onClick={handleRestoreDefaults}
            disabled={saving}
          >
            <RotateCcw size={15} /> Repor Modelo Padrão
          </button>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              disabled={saving}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="primary-gold-btn"
              style={{ padding: '9px 18px', fontSize: 13 }}
              onClick={handleSaveAll}
              disabled={saving}
            >
              <Save size={15} />{' '}
              {saving ? 'A guardar...' : 'Guardar Questões na Nuvem'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
