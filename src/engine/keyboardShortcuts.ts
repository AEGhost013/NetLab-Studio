/**
 * @file keyboardShortcuts.ts
 * @description Catálogo centralizado de atajos de teclado de NetLab Studio y utilidades
 * para validar cuándo el usuario está escribiendo dentro de un campo editable.
 */

export interface KeyboardShortcutItem {
  keys: string[];
  description: string;
}

export interface KeyboardShortcutGroup {
  id: string;
  title: string;
  items: KeyboardShortcutItem[];
}

export const KEYBOARD_SHORTCUT_GROUPS: KeyboardShortcutGroup[] = [
  {
    id: 'tools',
    title: 'Herramientas del Lienzo',
    items: [
      { keys: ['V'], description: 'Herramienta Seleccionar / Mover equipos' },
      { keys: ['C'], description: 'Cable Ethernet Cat6 entre puertos' },
      { keys: ['F'], description: 'Enlace de Fibra Óptica entre puertos' },
      { keys: ['P'], description: 'Ping Rápido punto a punto' },
      { keys: ['Esc'], description: 'Cancelar herramienta, cerrar ventana o deseleccionar' },
    ],
  },
  {
    id: 'editing',
    title: 'Edición y Topología',
    items: [
      { keys: ['Ctrl', 'Z'], description: 'Deshacer última acción' },
      { keys: ['Ctrl', 'Y'], description: 'Rehacer acción (también Ctrl+Shift+Z)' },
      { keys: ['Ctrl', 'D'], description: 'Duplicar equipo seleccionado' },
      { keys: ['Supr'], description: 'Eliminar equipo o enlace seleccionado' },
      { keys: ['↑ ↓ ← →'], description: 'Mover equipo seleccionado (Shift para paso largo)' },
    ],
  },
  {
    id: 'views',
    title: 'Vistas, Paneles y Ribbon',
    items: [
      { keys: ['1'], description: 'Cambiar a Vista 3D interactiva' },
      { keys: ['2'], description: 'Cambiar a Vista 2D' },
      { keys: ['L'], description: 'Abrir o cerrar Vista de Conexión VLAN (802.1Q)' },
      { keys: ['N'], description: 'Abrir o cerrar Enciclopedia NetPedia' },
      { keys: ['E'], description: 'Mostrar u ocultar Caja de Herramientas lateral' },
      { keys: ['M'], description: 'Mostrar u ocultar Panel de Tarea y Objetivos' },
      { keys: ['T'], description: 'Mostrar u ocultar Consola CLI e Inspector' },
      { keys: ['I'], description: 'Mostrar u ocultar Inspector de Paquetes' },
      { keys: ['Z'], description: 'Despejar Vista (ocultar o restaurar paneles)' },
      { keys: ['R'], description: 'Reacomodar ventanas flotantes' },
      { keys: ['Alt', '1..5'], description: 'Cambiar pestaña superior en modo Legacy' },
    ],
  },
  {
    id: 'simulation',
    title: 'Simulación, CLI y Guardado',
    items: [
      { keys: ['/'], description: 'Enfocar barra de comandos CLI (Esc para salir)' },
      { keys: ['Tab'], description: 'Autocompletar comando en Consola CLI' },
      { keys: ['↑ / ↓'], description: 'Navegar historial de comandos en Consola CLI' },
      { keys: ['Espacio'], description: 'Reproducir o pausar traza de paquetes' },
      { keys: ['[ / ]'], description: 'Salto anterior / siguiente en traza activa' },
      { keys: ['Ctrl', 'Enter'], description: 'Verificar objetivos de Misión o Reto BOM' },
      { keys: ['Ctrl', 'S'], description: 'Guardar partida en la colección' },
      { keys: ['Ctrl', 'E'], description: 'Exportar esquema de red con Prompt IA' },
      { keys: ['H'], description: 'Abrir Ayuda y Contexto IA' },
      { keys: ['?'], description: 'Abrir esta guía de atajos de teclado' },
    ],
  },
];

/**
 * Determina si el foco actual está dentro de un control de entrada de texto
 * para evitar disparar atajos de una sola tecla mientras el usuario escribe.
 */
export function isEditableEventTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    el.isContentEditable
  );
}
