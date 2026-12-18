/**
 * @file NetPediaPanel.tsx
 * @description Interfaz de la enciclopedia interactiva NetPedia dentro del espacio de trabajo:
 * búsqueda instantánea, filtros por categoría de red, lectura técnica estructurada,
 * comandos recomendados para probar en el simulador y ejemplos interactivos en vivo.
 */

import React, { useMemo, useState } from 'react';
import { BookOpen, Check, Copy, Search, Terminal } from 'lucide-react';
import {
  NETPEDIA_CATEGORIES,
  NETPEDIA_TOPICS,
  NetPediaCategory,
  NetPediaDemoId,
} from '../data/netpediaTopics';
import { getActivePluginNetPediaTopics } from '../engine/pluginRegistry';
import { ResourcePack } from '../types/network';
import { NetPediaDemoRenderer } from './NetPediaDemos';

interface UnifiedTopic {
  id: string;
  order: string;
  category: string;
  level: string;
  title: string;
  summary: string;
  howItWorks: string[];
  keyTakeaways: string[];
  cliTips: Array<{ command: string; note: string }>;
  demoId?: NetPediaDemoId;
  demoTitle?: string;
  demoSubtitle?: string;
  isPlugin: boolean;
}

function formatTopicAsMarkdown(topic: UnifiedTopic): string {
  const lines: string[] = [
    `# ${topic.order}. ${topic.title}`,
    '',
    `**Categoría:** ${topic.category} · **Nivel:** ${topic.level}`,
    '',
    `> ${topic.summary}`,
    '',
    '## Cómo funciona técnicamente',
    '',
    ...topic.howItWorks.flatMap((p) => [p, '']),
    '## Puntos clave en la práctica',
    '',
    ...topic.keyTakeaways.map((item) => `- ${item}`),
    '',
    '## Comandos CLI para probar en el laboratorio',
    '',
    ...topic.cliTips.map((tip) => `- \`${tip.command}\` — ${tip.note}`),
  ];
  return lines.join('\n').trim() + '\n';
}

export const NetPediaPanel: React.FC<{ activePacks?: ResourcePack[] }> = ({
  activePacks = [],
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<
    'Todos' | NetPediaCategory | 'Plugins'
  >('Todos');
  const [selectedTopicId, setSelectedTopicId] = useState<string>(NETPEDIA_TOPICS[0].id);
  const [copiedTopicId, setCopiedTopicId] = useState<string | null>(null);

  const allTopics = useMemo<UnifiedTopic[]>(() => {
    const core: UnifiedTopic[] = NETPEDIA_TOPICS.map((t) => ({
      ...t,
      isPlugin: false,
    }));
    const pluginTopics = getActivePluginNetPediaTopics(activePacks).map(
      (pt, idx): UnifiedTopic => ({
        id: pt.id,
        order: String(core.length + idx + 1).padStart(2, '0'),
        category: pt.category || 'Plugins',
        level: pt.level || 'Intermedio',
        title: pt.title,
        summary: pt.summary,
        howItWorks: pt.howItWorks,
        keyTakeaways: pt.keyTakeaways,
        cliTips: pt.cliTips || [],
        isPlugin: true,
      })
    );
    return [...core, ...pluginTopics];
  }, [activePacks]);

  const hasPluginTopics = useMemo(
    () => allTopics.some((t) => t.isPlugin),
    [allTopics]
  );

  const categoriesToShow: Array<'Todos' | NetPediaCategory | 'Plugins'> = useMemo(
    () =>
      hasPluginTopics
        ? [...NETPEDIA_CATEGORIES, 'Plugins']
        : [...NETPEDIA_CATEGORIES],
    [hasPluginTopics]
  );

  const handleCopyMarkdown = async (topic: UnifiedTopic) => {
    const markdown = formatTopicAsMarkdown(topic);
    try {
      await navigator.clipboard.writeText(markdown);
      setCopiedTopicId(topic.id);
      setTimeout(() => {
        setCopiedTopicId((prev) => (prev === topic.id ? null : prev));
      }, 2000);
    } catch {
      setCopiedTopicId(null);
    }
  };

  const filteredTopics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allTopics.filter((topic) => {
      const matchesCat =
        selectedCategory === 'Todos'
          ? true
          : selectedCategory === 'Plugins'
          ? topic.isPlugin
          : topic.category === selectedCategory;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        topic.title.toLowerCase().includes(q) ||
        topic.summary.toLowerCase().includes(q) ||
        topic.category.toLowerCase().includes(q) ||
        topic.cliTips.some((c) => c.command.toLowerCase().includes(q))
      );
    });
  }, [allTopics, searchQuery, selectedCategory]);

  const activeTopic =
    filteredTopics.find((t) => t.id === selectedTopicId) ||
    filteredTopics[0] ||
    allTopics[0];

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-noc-canvas text-slate-100">
      {/* Barra superior de búsqueda y filtros por categoría */}
      <div className="p-3 border-b border-noc-border bg-noc-surface space-y-2.5 shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar concepto, comando o documentación de plugin (ej. VLAN, firewall, portal, NAT)..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-noc-canvas border border-noc-border rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-noc-accent"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {categoriesToShow.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer transition-colors whitespace-nowrap ${
                selectedCategory === cat
                  ? 'bg-noc-accent text-noc-accent-text font-semibold'
                  : 'bg-noc-elevated text-slate-300 hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Cuerpo dividido: Índice lateral + Artículo y Ejemplo Interactivo */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        {/* Lista de temas */}
        <aside className="md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-noc-border bg-noc-surface/60 overflow-y-auto max-h-44 md:max-h-none divide-y divide-noc-border">
          {filteredTopics.length === 0 ? (
            <div className="p-4 text-xs text-slate-400">
              No se encontraron conceptos para "{searchQuery}".
            </div>
          ) : (
            filteredTopics.map((topic) => {
              const isSelected = topic.id === activeTopic.id;
              const isCopied = copiedTopicId === topic.id;
              return (
                <div
                  key={topic.id}
                  className={`flex items-start justify-between gap-1.5 px-3 py-2.5 transition-colors ${
                    isSelected
                      ? 'bg-noc-elevated text-slate-100'
                      : 'text-slate-300 hover:bg-noc-elevated/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedTopicId(topic.id)}
                    className="flex-1 text-left cursor-pointer space-y-0.5 min-w-0"
                  >
                    <div className="text-[10px] font-mono text-slate-400 truncate">
                      {topic.order} · {topic.category} · {topic.level}
                    </div>
                    <div
                      className={`text-xs font-medium leading-snug ${
                        isSelected ? 'text-noc-accent font-semibold' : 'text-slate-200'
                      }`}
                    >
                      {topic.title}
                    </div>
                  </button>
                  <button
                    type="button"
                    title="Copiar concepto como Markdown"
                    aria-label={`Copiar ${topic.title} como Markdown`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCopyMarkdown(topic);
                    }}
                    className="p-1 text-slate-400 hover:text-noc-accent rounded cursor-pointer shrink-0 mt-0.5"
                  >
                    {isCopied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              );
            })
          )}
        </aside>

        {/* Contenido técnico + Simulador interactivo */}
        <article className="flex-1 overflow-y-auto p-5 space-y-6">
          <header className="space-y-2 border-b border-noc-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-mono text-noc-accent">
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {activeTopic.order} · {activeTopic.category} · {activeTopic.level}
                  {activeTopic.isPlugin ? ' · Extensión' : ''}
                </span>
              </div>

              <button
                type="button"
                onClick={() => handleCopyMarkdown(activeTopic)}
                className="px-2.5 py-1 text-[11px] font-semibold bg-noc-elevated hover:bg-noc-border text-slate-100 border border-noc-border rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedTopicId === activeTopic.id ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-noc-accent" />
                )}
                {copiedTopicId === activeTopic.id ? 'Markdown Copiado' : 'Copiar Markdown'}
              </button>
            </div>
            <h2 className="font-display text-lg font-semibold text-slate-100">
              {activeTopic.title}
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">{activeTopic.summary}</p>
          </header>

          {/* Ejemplo interactivo (solo en temas core con demoId) */}
          {activeTopic.demoId && (
            <section className="p-4 rounded-lg border border-noc-border bg-noc-surface space-y-3">
              <div className="space-y-0.5">
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  {activeTopic.demoTitle}
                </h3>
                <p className="text-[11px] text-slate-400">{activeTopic.demoSubtitle}</p>
              </div>
              <NetPediaDemoRenderer demoId={activeTopic.demoId} />
            </section>
          )}

          {/* Explicación paso a paso */}
          {activeTopic.howItWorks.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Cómo funciona técnicamente
              </h3>
              <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
                {activeTopic.howItWorks.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}
              </div>
            </section>
          )}

          {/* Puntos clave */}
          {activeTopic.keyTakeaways.length > 0 && (
            <section className="space-y-2">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Puntos clave en la práctica
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
                {activeTopic.keyTakeaways.map((item, idx) => (
                  <li key={idx}>· {item}</li>
                ))}
              </ul>
            </section>
          )}

          {/* Comandos relacionados en NetLab Studio */}
          {activeTopic.cliTips.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-noc-accent" />
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Comandos CLI para probar en tus equipos
                </h3>
              </div>
              <div className="rounded-md border border-noc-border bg-noc-surface divide-y divide-noc-border">
                {activeTopic.cliTips.map((tip) => (
                  <div key={tip.command} className="px-3 py-2 space-y-0.5">
                    <code className="block font-mono text-xs text-noc-accent">
                      {tip.command}
                    </code>
                    <span className="block text-[11px] text-slate-400">{tip.note}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </article>
      </div>
    </div>
  );
};
