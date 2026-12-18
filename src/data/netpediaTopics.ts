/**
 * @file netpediaTopics.ts
 * @description Catálogo estructurado de conceptos técnicos para NetPedia, la enciclopedia
 * interactiva de redes integrada en NetLab Studio. Cada entrada combina explicación técnica,
 * comandos CLI aplicables en el laboratorio y un simulador interactivo dedicado.
 */

export type NetPediaCategory =
  | 'Fundamentos'
  | 'Capa 2'
  | 'Capa 3'
  | 'Servicios y NAT';

export type NetPediaDemoId =
  | 'osi-encapsulation'
  | 'cidr-subnet'
  | 'arp-resolution'
  | 'switch-mac-table'
  | 'vlan-8021q'
  | 'routing-ttl'
  | 'nat-translation'
  | 'dhcp-dns';

export interface NetPediaCommandTip {
  command: string;
  note: string;
}

export interface NetPediaTopic {
  id: string;
  order: string;
  title: string;
  category: NetPediaCategory;
  level: 'Principiante' | 'Intermedio' | 'Avanzado';
  summary: string;
  howItWorks: string[];
  keyTakeaways: string[];
  cliTips: NetPediaCommandTip[];
  demoId: NetPediaDemoId;
  demoTitle: string;
  demoSubtitle: string;
}

export const NETPEDIA_CATEGORIES: Array<'Todos' | NetPediaCategory> = [
  'Todos',
  'Fundamentos',
  'Capa 2',
  'Capa 3',
  'Servicios y NAT',
];

export const NETPEDIA_TOPICS: NetPediaTopic[] = [
  {
    id: 'osi-encapsulation',
    order: '01',
    title: 'Encapsulación y Modelo OSI / TCP-IP',
    category: 'Fundamentos',
    level: 'Principiante',
    summary:
      'Cómo viajan los datos por la red envolviéndose en cabeceras sucesivas (Ethernet, IP, Transporte) y qué inspecciona cada equipo en el camino.',
    howItWorks: [
      'Cuando una aplicación (como HTTP o Ping) envía datos, cada capa agrega su propia cabecera de control antes de transmitir bits por el cable Cat6 o Fibra.',
      'Un Switch L2 únicamente lee la cabecera de Capa 2 (MAC origen/destino y etiqueta VLAN 802.1Q) para decidir por qué puerto reenviar la trama, sin abrir la IP.',
      'Un Router L3 desencapsula la trama Ethernet, inspecciona la IP destino en Capa 3, consulta su tabla de rutas y vuelve a encapsular el paquete con una nueva cabecera Ethernet para el siguiente salto.',
    ],
    keyTakeaways: [
      'Las direcciones IP de origen y destino normalmente permanecen iguales de extremo a extremo (salvo cuando hay NAT).',
      'Las direcciones MAC cambian en cada enlace punto a punto al atravesar un Router.',
      'Un cable desconectado o una interfaz en estado DOWN interrumpe la Capa 1 antes de cualquier análisis L2 o L3.',
    ],
    cliTips: [
      { command: 'ip addr', note: 'Muestra direcciones MAC (Capa 2) e IP/CIDR (Capa 3) del equipo.' },
      { command: 'ping 192.168.10.20', note: 'Genera tráfico ICMP observable paso a paso en el Inspector de Paquetes.' },
    ],
    demoId: 'osi-encapsulation',
    demoTitle: 'Inspector Interactivo de Encapsulación por Capas',
    demoSubtitle: 'Selecciona una capa o activa el etiquetado 802.1Q para ver cómo se envuelve la trama y qué equipos la leen.',
  },
  {
    id: 'cidr-subnet',
    order: '02',
    title: 'Direcciones IPv4, Máscaras y Subredes (CIDR)',
    category: 'Fundamentos',
    level: 'Principiante',
    summary:
      'Cómo la máscara de red divide una dirección IPv4 de 32 bits en porción de Red y porción de Host para determinar si dos equipos están en la misma LAN.',
    howItWorks: [
      'La notación CIDR (como /24 o /26) indica cuántos bits iniciales de los 32 bits totales identifican a la red. Los bits restantes identifican a cada dispositivo individual.',
      'Antes de enviar un paquete, un equipo compara su propia dirección de red con la de destino aplicando una operación lógica AND entre la IP y la máscara.',
      'Si ambos comparten la misma dirección de red, el host intenta entrega directa en Capa 2 (usando ARP). Si pertenecen a redes distintas, envía el paquete hacia su Default Gateway.',
    ],
    keyTakeaways: [
      'La primera dirección de una subred es el identificador de red y la última es Broadcast; ambas son reservadas y no se asignan a hosts.',
      'Un prefijo /30 deja solo 2 IPs útiles (ideal para enlaces punto a punto entre routers); un /24 ofrece 254 hosts útiles.',
      'Configurar una máscara incorrecta en un PC hace que crea que un vecino está lejos (o que un equipo remoto está en su LAN), rompiendo la comunicación.',
    ],
    cliTips: [
      { command: 'set ip eth0 192.168.10.10/24', note: 'Asigna IPv4 y prefijo CIDR a una interfaz.' },
      { command: 'set gw 192.168.10.1', note: 'Define el Router de salida para redes fuera de la subred local.' },
    ],
    demoId: 'cidr-subnet',
    demoTitle: 'Calculadora y Comprobador Interactivo de Subredes CIDR',
    demoSubtitle: 'Ajusta el prefijo CIDR o prueba dos direcciones IP para visualizar la máscara binaria y saber si requieren Gateway.',
  },
  {
    id: 'arp-resolution',
    order: '03',
    title: 'Protocolo ARP (Resolución IP hacia MAC)',
    category: 'Capa 2',
    level: 'Principiante',
    summary:
      'El mecanismo mediante el cual un equipo descubre la dirección física MAC asociada a una dirección IPv4 dentro de su mismo segmento local.',
    howItWorks: [
      'Aunque conozcas la IP destino (o la IP de tu Gateway), las tarjetas de red necesitan la MAC destino para armar la trama Ethernet de Capa 2.',
      'Si la IP buscada no está en la caché ARP local, el emisor envía un ARP Request en Broadcast (MAC destino FF:FF:FF:FF:FF:FF) preguntando a toda la LAN quién posee esa IP.',
      'Únicamente el dispositivo dueño de esa IP responde con un ARP Reply en Unicast entregando su MAC. Ambos guardan la asociación en caché para futuros envíos.',
    ],
    keyTakeaways: [
      'El tráfico ARP Broadcast no atraviesa Routers; queda contenido dentro de su VLAN o subred local.',
      'Para enviar paquetes a Internet u otra subred, el host hace ARP por la IP de su Gateway, nunca por la IP remota final.',
      'En el primer Ping tras encender la red es normal observar pasos ARP previos al ICMP Echo.',
    ],
    cliTips: [
      { command: 'arp -a', note: 'Consulta las asociaciones IP -> MAC aprendidas actualmente en caché.' },
      { command: 'ping 10.0.0.2', note: 'Dispara resolución ARP automática si la MAC aún no es conocida.' },
    ],
    demoId: 'arp-resolution',
    demoTitle: 'Simulador Paso a Paso de ARP Request y Reply',
    demoSubtitle: 'Observa cómo el Broadcast ARP recorre el Switch y cómo solo el dueño de la IP responde en Unicast.',
  },
  {
    id: 'switch-mac-table',
    order: '04',
    title: 'Switching L2, Tabla MAC y Flooding',
    category: 'Capa 2',
    level: 'Principiante',
    summary:
      'Cómo aprende un Switch qué dispositivo está conectado en cada puerto físico y cuándo reenvía por un único puerto o inunda todos.',
    howItWorks: [
      'Un Switch inicia con su tabla CAM/MAC vacía. Cada vez que entra una trama por un puerto, registra la MAC de origen junto con el puerto y la VLAN de entrada.',
      'Luego busca la MAC de destino en su tabla: si existe una coincidencia, reenvía la trama exclusivamente por ese puerto (Unicast selectivo).',
      'Si la MAC destino es desconocida (Unknown Unicast) o es Broadcast (FF:FF:FF:FF:FF:FF), el Switch replica la trama por todos los puertos de esa misma VLAN excepto por donde llegó (Flooding).',
    ],
    keyTakeaways: [
      'El aprendizaje de la tabla MAC ocurre siempre mirando la dirección de ORIGEN de cada trama entrante.',
      'La tabla MAC es dinámica: tras unos segundos o al enviar tramas de respuesta, los envíos dejan de inundar la red.',
      'A diferencia de un Hub antiguo, un Switch aísla colisiones por puerto y evita tráfico innecesario una vez que aprende las MACs.',
    ],
    cliTips: [
      { command: 'show mac-address-table', note: 'Lista las MACs aprendidas dinámicamente por puerto y VLAN en el Switch.' },
      { command: 'ifdown eth1 / ifup eth1', note: 'Simula desconectar o reactivar un puerto físico específico.' },
    ],
    demoId: 'switch-mac-table',
    demoTitle: 'Laboratorio Interactivo de Aprendizaje MAC en Switch',
    demoSubtitle: 'Envía tramas entre PCs y observa cuándo el Switch hace Flooding vs Unicast selectivo al poblar su tabla MAC.',
  },
  {
    id: 'vlan-8021q',
    order: '05',
    title: 'VLANs, Puertos Access/Trunk (IEEE 802.1Q)',
    category: 'Capa 2',
    level: 'Intermedio',
    summary:
      'Segmentación lógica de un Switch físico en múltiples redes aisladas y transporte multi-VLAN mediante etiquetas 802.1Q en enlaces Trunk.',
    howItWorks: [
      'Un puerto en modo Access pertenece a una única VLAN (ej. VLAN 10 Ventas). El PC conectado envía tramas Ethernet normales sin saber que existe una VLAN.',
      'Para transportar múltiples VLANs entre dos Switches o hacia un Router (Router-on-a-Stick), se usa un puerto Trunk que inserta una etiqueta de 4 bytes (802.1Q Tag) con el número de VLAN.',
      'Dos equipos en VLANs diferentes no pueden comunicarse directamente en Capa 2 aunque compartan el mismo Switch; necesitan un Router o subinterfaz L3 para enrutar entre VLANs.',
    ],
    keyTakeaways: [
      'En el extremo del Router, cada VLAN requiere una subinterfaz lógica (ej. eth0.10 y eth0.20) con su propia IP de Gateway.',
      'Si una VLAN no está incluida en la lista de VLANs permitidas del puerto Trunk, el Switch descartará la trama.',
      'Las VLANs mejoran la seguridad, reducen el alcance del Broadcast y optimizan la infraestructura física.',
    ],
    cliTips: [
      { command: 'vlan access eth1 10', note: 'Asigna un puerto de Switch en modo Access a la VLAN 10.' },
      { command: 'vlan trunk eth0 10,20', note: 'Permite el paso etiquetado 802.1Q de las VLANs 10 y 20.' },
      { command: 'subif eth0.10 10.10.10.1/24', note: 'Crea subinterfaz Router-on-a-Stick para dar Gateway a VLAN 10.' },
      { command: 'show vlan', note: 'Inspecciona el modo y VLANs asignadas en cada puerto del Switch.' },
    ],
    demoId: 'vlan-8021q',
    demoTitle: 'Simulador Interactivo de Puertos Access y Trunk 802.1Q',
    demoSubtitle: 'Cambia las VLANs de los puertos o la lista permitida del Trunk y comprueba qué tramas cruzan o se bloquean.',
  },
  {
    id: 'routing-ttl',
    order: '06',
    title: 'Enrutamiento Estático IPv4, Saltos y TTL',
    category: 'Capa 3',
    level: 'Intermedio',
    summary:
      'Cómo deciden los Routers el siguiente salto (Next-Hop) hacia redes remotas y cómo evita el campo TTL bucles infinitos.',
    howItWorks: [
      'Un Router solo conoce de forma automática las redes directamente conectadas a sus interfaces activas. Para alcanzar subredes detrás de otro Router necesita rutas estáticas.',
      'Una ruta estática indica: "para llegar a la red X/CIDR, entrega el paquete al Next-Hop Y". El criterio de selección siempre prioriza el prefijo más específico (Longest Prefix Match).',
      'En cada Router atravesado, el campo TTL (Time To Live) de la cabecera IP se decrementa en 1. Si llega a 0 antes de alcanzar el destino, el Router descarta el paquete.',
    ],
    keyTakeaways: [
      'La conectividad requiere rutas válidas tanto de ida como de vuelta (el destino debe saber cómo volver al origen).',
      'Windows usa típicamente TTL=128 por defecto y Linux/RouterOS TTL=64, lo que permite inferir saltos con traceroute.',
      'Si falta una ruta en cualquiera de los routers intermedios, el paquete muere con error "No route to host".',
    ],
    cliTips: [
      { command: 'route add 10.20.0.0/24 172.16.0.2', note: 'Agrega una ruta estática hacia la red 10.20.0.0/24 vía 172.16.0.2.' },
      { command: 'route -n', note: 'Muestra la tabla de enrutamiento completa del dispositivo.' },
      { command: 'traceroute 10.20.0.10', note: 'Muestra cada Router intermedio atravesado hasta el destino.' },
    ],
    demoId: 'routing-ttl',
    demoTitle: 'Simulador de Saltos L3, Ruta Estática y TTL',
    demoSubtitle: 'Activa o desactiva la ruta estática en Router-1 y ajusta el TTL inicial para ver qué ocurre en cada salto.',
  },
  {
    id: 'nat-translation',
    order: '07',
    title: 'Traducción de Direcciones NAT (SNAT y DNAT)',
    category: 'Servicios y NAT',
    level: 'Avanzado',
    summary:
      'Cómo permite SNAT que redes privadas salgan a Internet/WAN bajo una IP pública y cómo expone DNAT servicios internos hacia el exterior.',
    howItWorks: [
      'Las direcciones IPv4 privadas (192.168.x.x, 10.x.x.x, 172.16-31.x.x) no son enrutables en redes públicas WAN.',
      'Con SNAT (Source NAT / Masquerade), el Router de borde reemplaza la IP origen privada del paquete saliente por su propia IP pública de salida y recuerda la sesión para devolver la respuesta.',
      'Con DNAT (Destination NAT / Port Forwarding), un paquete externo dirigido a la IP pública del Router es traducido para entregarse a la IP privada de un servidor Web interno.',
    ],
    keyTakeaways: [
      'SNAT modifica la IP de ORIGEN al salir de la LAN hacia la WAN.',
      'DNAT modifica la IP de DESTINO al entrar desde la WAN hacia un servidor de la LAN.',
      'Además de configurar la regla NAT, el servidor interno debe tener configurado al Router como su Default Gateway para poder responder.',
    ],
    cliTips: [
      { command: 'nat snat 192.168.1.0/24 eth1', note: 'Activa Masquerade para la red LAN saliendo por la interfaz WAN eth1.' },
      { command: 'nat dnat 203.0.113.5 192.168.1.50 eth1', note: 'Redirige tráfico entrante en 203.0.113.5 hacia el servidor interno.' },
      { command: 'show nat', note: 'Inspecciona reglas configuradas y traducciones registradas en tiempo real.' },
    ],
    demoId: 'nat-translation',
    demoTitle: 'Inspector Interactivo de Cabeceras SNAT y DNAT',
    demoSubtitle: 'Alterna entre SNAT saliente y DNAT entrante para observar la transformación exacta de IP origen/destino en el Router.',
  },
  {
    id: 'dhcp-dns',
    order: '08',
    title: 'Servicios de Red: DHCP (DORA) y DNS',
    category: 'Servicios y NAT',
    level: 'Intermedio',
    summary:
      'Asignación automática de parámetros IP mediante el intercambio DHCP de 4 pasos y traducción de nombres de dominio legible a IPv4 con DNS.',
    howItWorks: [
      'Cuando un host solicita IP dinámica con DHCP ejecuta el ciclo DORA: Discover (Broadcast), Offer (Servidor ofrece IP disponible), Request (Cliente confirma) y Acknowledge (Servidor confirma concesión/lease).',
      'Junto con la IP y la máscara CIDR, DHCP entrega automáticamente el Default Gateway y el servidor DNS del cliente.',
      'Cuando luego ejecutas ping o curl hacia un dominio (ej. web.empresa.local), el cliente consulta primero al servidor DNS (registro A) para obtener la IPv4 antes de enviar el tráfico real.',
    ],
    keyTakeaways: [
      'DHCP Discover es Broadcast L2: si el servidor DHCP está en otra VLAN o red, requiere estar en la misma subred o usar un agente Relay.',
      'Sin un servidor DNS configurado o sin registro A creado, los pings por IP funcionan pero las peticiones por nombre fallan.',
      'En NetLab Studio puedes probar el flujo completo ejecutando dhclient en un PC y luego curl hacia un dominio.',
    ],
    cliTips: [
      { command: 'dhclient eth0', note: 'Ejecuta DORA en el cliente para recibir IP, máscara, Gateway y DNS.' },
      { command: 'dns add web.local 192.168.10.50', note: 'Agrega un registro DNS tipo A en un servidor.' },
      { command: 'curl web.local', note: 'Resuelve el nombre por DNS y consulta el servidor HTTP.' },
    ],
    demoId: 'dhcp-dns',
    demoTitle: 'Simulador Interactivo DHCP (DORA) + Resolución DNS',
    demoSubtitle: 'Ejecuta la secuencia DORA para obtener configuración IP automática y luego resuelve nombres de dominio reales.',
  },
];
