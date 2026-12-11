import { Lead, User } from './types';

export const initialUsers: User[] = [
  {
    id: 'u0',
    username: 'jacosta',
    name: 'Jasmel Acosta',
    email: 'jasmelacosta@gmail.com',
    password: 'admin123',
    role: 'admin',
    country: 'Global',
    avatarUrl: 'https://i.pravatar.cc/150?u=jasmel'
  },
  {
    id: 'u1',
    username: 'nmesa',
    name: 'NANCY MESA BLANDON',
    email: 'Lidermarketingonline@espaciosimportados.com.co',
    phone: '3202174861',
    password: '3202174861',
    role: 'admin',
    country: 'Colombia',
    avatarUrl: 'https://i.pravatar.cc/150?u=nancymesa'
  },
  {
    id: 'u2',
    username: 'jperez',
    name: 'Juan Pérez',
    email: 'juan@saleinnovation.com',
    password: 'ventas123',
    role: 'sales',
    country: 'Colombia',
    avatarUrl: 'https://i.pravatar.cc/150?u=juan'
  },
  {
    id: 'u3',
    username: 'mgarcia',
    name: 'María García',
    email: 'maria@saleinnovation.com',
    password: 'ventas123',
    role: 'sales',
    country: 'México',
    avatarUrl: 'https://i.pravatar.cc/150?u=maria'
  },
  {
    id: 'u4',
    username: 'asilva',
    name: 'Ana Silva',
    email: 'ana@saleinnovation.com',
    password: 'ventas123',
    role: 'sales',
    country: 'Argentina',
    avatarUrl: 'https://i.pravatar.cc/150?u=ana'
  },
  {
    id: 'u5',
    username: 'juandavid',
    name: 'Juan David',
    email: 'juandavid@espaciosimportados.com.co',
    password: 'admin123',
    role: 'admin',
    country: 'Colombia',
    avatarUrl: 'https://i.pravatar.cc/150?u=juandavid'
  },
  {
    id: 'u6',
    username: 'alexander',
    name: 'Alexander',
    email: 'alexander@espaciosimportados.com.co',
    password: 'ventas123',
    role: 'sales',
    country: 'Colombia',
    avatarUrl: 'https://i.pravatar.cc/150?u=alexander'
  },
  {
    id: 'u7',
    username: 'jmoncada',
    name: 'Juan Carlos Moncada',
    email: 'ejecutivocomercial1@espaciosimportados.com.co',
    phone: '316 4093233',
    password: 'Moncada3233',
    role: 'sales',
    country: 'Colombia',
    avatarUrl: 'https://i.pravatar.cc/150?u=ejecutivocomercial1'
  },
  {
    id: 'u8',
    username: 'srestrepo',
    name: 'Sebastian Restrepo Gonzalez',
    email: 'ejecutivocomercial2@espaciosimportados.com.co',
    phone: '310 8573425',
    password: 'Restrepo3425',
    role: 'sales',
    country: 'Colombia',
    avatarUrl: 'https://i.pravatar.cc/150?u=ejecutivocomercial2'
  },
  {
    id: 'u9',
    username: 'dmejia',
    name: 'Diego Mejía',
    email: 'ejecutivocomercial4@espaciosimportados.com.co',
    phone: '314 2337199',
    password: 'Mejia7199',
    role: 'sales',
    country: 'Colombia',
    avatarUrl: 'https://i.pravatar.cc/150?u=ejecutivocomercial4'
  },
  {
    id: 'u10',
    username: 'cecheverri',
    name: 'Carlos Echeverri',
    email: 'ejecutivocomercial7@espaciosimportados.com.co',
    phone: '321 2754681',
    password: 'Echeverri4681',
    role: 'sales',
    country: 'Colombia',
    avatarUrl: 'https://i.pravatar.cc/150?u=ejecutivocomercial7'
  },
  {
    id: 'u11',
    username: 'ctorres',
    name: 'Camilo Andres Torres',
    email: 'marketing1@espaciosimportados.com.co',
    phone: '310 4578337',
    password: 'Torres8337',
    role: 'sales',
    country: 'Colombia',
    avatarUrl: 'https://i.pravatar.cc/150?u=marketing1'
  },
  {
    id: 'u12',
    username: 'yavendano',
    name: 'Yuldor Steven Avendaño',
    email: 'marketing2@espaciosimportados.com.co',
    phone: '310 5769694',
    password: 'Avendano9694',
    role: 'sales',
    country: 'Colombia',
    avatarUrl: 'https://i.pravatar.cc/150?u=marketing2'
  },
  {
    id: 'u13',
    username: 'harroyave',
    name: 'Henderson Patrick Arroyave',
    email: 'marketing3@espaciosimportados.com.co',
    phone: '320 2174854',
    password: 'Arroyave4854',
    role: 'sales',
    country: 'Colombia',
    avatarUrl: 'https://i.pravatar.cc/150?u=marketing3'
  },
  {
    id: 'u14',
    username: 'storres',
    name: 'Sandra Patricia Torres',
    email: 'lidercomercialsuroccidente@espaciosimportados.com.co',
    phone: '314 2371684',
    password: 'Sandra1684',
    role: 'sales',
    country: 'Colombia',
    avatarUrl: 'https://i.pravatar.cc/150?u=lidercomercialsuroccidente'
  },
  {
    id: 'u15',
    username: 'jreyes',
    name: 'Jairo Andres Reyes',
    email: 'lidercomercialcentrooriente@espaciosimportados.com.co',
    phone: '300 6263009',
    password: 'Reyes3009',
    role: 'sales',
    country: 'Colombia',
    avatarUrl: 'https://i.pravatar.cc/150?u=lidercomercialcentrooriente'
  }
];

export const initialLeads: Lead[] = [
  {
    "id": "1",
    "nombre": "Carlos",
    "apellido": "Ramírez",
    "empresa": "TechAndes S.A.",
    "pais": "Colombia",
    "estado": "contactado",
    "valorEstimado": 45000,
    "email": "carlos.ramirez@techandes.co",
    "telefono": "+57 300 123 4567",
    "fotoUrl": "https://i.pravatar.cc/150?u=carlos",
    "detalles": "Interesado en solución corporativa para 50 usuarios.",
    "assignedTo": "u2",
    "priority": "high",
    "nextFollowUp": "2026-07-20T10:00:00Z",
    "notas": [
      {
        "id": "n1",
        "type": "text",
        "content": "Llamada inicial muy positiva. Pedirá presupuesto para Q3.",
        "timestamp": "2026-07-15T10:00:00Z"
      }
    ],
    "historial": [
      {
        "id": "h1",
        "action": "Lead ingresado desde Feria ExpoTech Bogotá",
        "timestamp": "2026-07-14T09:00:00Z",
        "user": "Admin"
      },
      {
        "id": "h2",
        "action": "Estado cambiado a Contactado",
        "timestamp": "2026-07-15T10:30:00Z",
        "user": "Juan Pérez"
      }
    ]
  },
  {
    "id": "2",
    "nombre": "Laura",
    "apellido": "Gómez",
    "empresa": "Innovación MX",
    "pais": "México",
    "estado": "cotizacion",
    "valorEstimado": 120000,
    "email": "lgomez@innovamx.com",
    "telefono": "+52 55 1234 5678",
    "fotoUrl": "https://i.pravatar.cc/150?u=laura",
    "detalles": "Buscan reemplazar su CRM actual. Requieren demo técnica.",
    "assignedTo": "u3",
    "priority": "high",
    "nextFollowUp": "2026-07-19T14:00:00Z",
    "notas": [
      {
        "id": "n2",
        "type": "voice",
        "content": "Audio transcrito: La clienta necesita integración con su ERP interno. Revisar documentación de API.",
        "timestamp": "2026-07-16T14:20:00Z"
      }
    ],
    "historial": [
      {
        "id": "h3",
        "action": "Lead ingresado desde Inbound Web",
        "timestamp": "2026-07-10T11:00:00Z",
        "user": "Sistema"
      },
      {
        "id": "h4",
        "action": "Demo realizada",
        "timestamp": "2026-07-12T16:00:00Z",
        "user": "María García"
      },
      {
        "id": "h5",
        "action": "Cotización #4402 enviada",
        "timestamp": "2026-07-16T15:00:00Z",
        "user": "María García"
      }
    ]
  },
  {
    "id": "3",
    "nombre": "Diego",
    "apellido": "Vidal",
    "empresa": "Logística Sur",
    "pais": "Chile",
    "estado": "no_contactado",
    "valorEstimado": 15000,
    "email": "dvidal@logsur.cl",
    "telefono": "+56 9 1234 5678",
    "fotoUrl": "https://i.pravatar.cc/150?u=diego",
    "detalles": "Base de datos fría comprada a partner.",
    "assignedTo": "u2",
    "priority": "low",
    "notas": [],
    "historial": [
      {
        "id": "h6",
        "action": "Lead importado en batch",
        "timestamp": "2026-07-17T08:00:00Z",
        "user": "Admin Master"
      }
    ]
  },
  {
    "id": "4",
    "nombre": "María",
    "apellido": "Fernández",
    "empresa": "Constructora del Sol",
    "pais": "Perú",
    "estado": "cerrado",
    "valorEstimado": 85000,
    "email": "mfernandez@csol.pe",
    "telefono": "+51 987 654 321",
    "fotoUrl": "https://i.pravatar.cc/150?u=maria",
    "detalles": "Cierre anual de licencias. Pago a 30 días.",
    "assignedTo": "u3",
    "priority": "medium",
    "notas": [
      {
        "id": "n3",
        "type": "text",
        "content": "Contrato firmado. Proceder con onboarding.",
        "timestamp": "2026-07-01T09:30:00Z"
      }
    ],
    "historial": [
      {
        "id": "h7",
        "action": "Venta cerrada",
        "timestamp": "2026-07-01T09:30:00Z",
        "user": "María García"
      }
    ]
  },
  {
    "id": "5",
    "nombre": "Javier",
    "apellido": "López",
    "empresa": "Retail Global",
    "pais": "Colombia",
    "estado": "no_contactado",
    "valorEstimado": 60000,
    "email": "jlopez@retailglobal.co",
    "telefono": "+57 311 987 6543",
    "detalles": "Contacto referido por Laura Gómez.",
    "assignedTo": "u2",
    "priority": "medium",
    "notas": [],
    "historial": [
      {
        "id": "h8",
        "action": "Lead creado manualmente",
        "timestamp": "2026-07-17T10:15:00Z",
        "user": "Juan Pérez"
      }
    ]
  },
  {
    "id": "csv-1",
    "nombre": "Cerbanto",
    "apellido": "",
    "empresa": "Casa decorativo",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "cerbanto@casadecorativo.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Gerente | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: Presentacion | Resultado: Visitar hija e hijo encargados de compras e importaciones | Mes: June",
    "assignedTo": "u2",
    "priority": "low",
    "lastContacted": "2026-06-29T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-0",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-06-29T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-2",
    "nombre": "Sandra",
    "apellido": "",
    "empresa": "Sicon",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "sandra@sicon.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Importaciones | Ciudad: Quito | Tipo de Visita: Presencial | Resultado: Se retira en septiembre, Hernan sigue con la operación | Mes: June",
    "assignedTo": "u3",
    "priority": "low",
    "lastContacted": "2026-06-30T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-1",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-06-30T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-3",
    "nombre": "Hernan",
    "apellido": "",
    "empresa": "Sicon",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "hernan@sicon.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Gerencia Importac. | Ciudad: Quito | Tipo de Visita: Presencial | Mes: June",
    "assignedTo": "u4",
    "priority": "low",
    "lastContacted": "2026-06-30T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-2",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-06-30T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-4",
    "nombre": "Javier",
    "apellido": "",
    "empresa": "Sicon",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "javier@sicon.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Gerencia general | Ciudad: Quito | Tipo de Visita: Presencial | Mes: June",
    "assignedTo": "u2",
    "priority": "low",
    "lastContacted": "2026-06-30T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-3",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-06-30T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-5",
    "nombre": "Bryan",
    "apellido": "",
    "empresa": "Sicon",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "bryan@sicon.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Analista import. | Ciudad: Quito | Tipo de Visita: Presencial | Mes: June",
    "assignedTo": "u3",
    "priority": "low",
    "lastContacted": "2026-06-30T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-4",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-06-30T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-6",
    "nombre": "Carlos",
    "apellido": "",
    "empresa": "Sicon",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "carlos@sicon.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Ingen.Proyectos | Ciudad: Quito | Tipo de Visita: Presencial | Mes: June",
    "assignedTo": "u4",
    "priority": "low",
    "lastContacted": "2026-06-30T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-5",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-06-30T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-7",
    "nombre": "Carlos",
    "apellido": "Leon",
    "empresa": "Ferroco",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "carlos@ferroco.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Gerente | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: Seguimiento | Resultado: Entrega muestra teja tipo zinc | Mes: June",
    "assignedTo": "u2",
    "priority": "low",
    "lastContacted": "2026-06-30T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-6",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-06-30T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-8",
    "nombre": "Fabricio",
    "apellido": "",
    "empresa": "Protechos",
    "pais": "Ecuador",
    "estado": "cotizacion",
    "valorEstimado": 0,
    "email": "fabricio@protechos.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Gerente | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: Presentacion | Resultado: Proforma cielo raso, piso spc, teja colonial | Mes: June",
    "assignedTo": "u3",
    "priority": "low",
    "lastContacted": "2026-06-30T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-7",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-06-30T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-9",
    "nombre": "Viviana",
    "apellido": "",
    "empresa": "casa decorativa",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "viviana@casadecorativa.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Hija Propietario | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: Presentacion | Resultado: compras locales las que hace | Mes: June",
    "assignedTo": "u4",
    "priority": "low",
    "lastContacted": "2026-06-30T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-8",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-06-30T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-10",
    "nombre": "Alexander",
    "apellido": "",
    "empresa": "Kronoxela casa dec.",
    "pais": "Ecuador",
    "estado": "cotizacion",
    "valorEstimado": 0,
    "email": "alexander@kronoxelacasadec.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Hijo Propietario | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: Presentacion | Resultado: Encargado de importaciones, marca propia piso, proforma wpc redondo, exterior, cielo raso 20*560 | Mes: June",
    "assignedTo": "u2",
    "priority": "low",
    "lastContacted": "2026-06-30T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-9",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-06-30T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-11",
    "nombre": "Marco",
    "apellido": "Ayala",
    "empresa": "Lineark",
    "pais": "Ecuador",
    "estado": "cotizacion",
    "valorEstimado": 0,
    "email": "marco@lineark.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Gerente | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: Presentacion | Resultado: Importador directo, proforma cielo raso, wpc, piso | Mes: July",
    "assignedTo": "u3",
    "priority": "low",
    "lastContacted": "2026-07-01T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-10",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-07-01T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-12",
    "nombre": "Charlie,",
    "apellido": "nataly",
    "empresa": "Dekoliv",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "charlie@dekoliv.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: gerente | Ciudad: guayaquil | Tipo de Visita: Presencial | Objetivo: Seguimiento | Resultado: Contenedores dekoliv, cielo raso wpc. Se habla con jdg. | Mes: July",
    "assignedTo": "u4",
    "priority": "low",
    "lastContacted": "2026-07-01T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-11",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-07-01T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-13",
    "nombre": "Charlie",
    "apellido": "",
    "empresa": "Dekoliv",
    "pais": "Ecuador",
    "estado": "cotizacion",
    "valorEstimado": 0,
    "email": "charlie@dekoliv.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Gerente | Ciudad: guayaquil | Tipo de Visita: Presencial | Objetivo: Seguimiento | Resultado: Estado de cuenta Ana y loja, propuestas vinil foil | Mes: July",
    "assignedTo": "u2",
    "priority": "low",
    "lastContacted": "2026-07-02T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-12",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-07-02T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-14",
    "nombre": "Luis",
    "apellido": "",
    "empresa": "Ciamdeg",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 1350,
    "email": "luis@ciamdeg.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Gerente | Ciudad: guayaquil | Tipo de Visita: Presencial | Objetivo: Conciliar saldo, pago, nuevo pedido | Resultado: Actualizacion saldos, contenedores en transito, se acuerda don JDG descuento U$1,350 fletes, ofertar piso spc | Mes: July",
    "assignedTo": "u3",
    "priority": "low",
    "lastContacted": "2026-07-02T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-13",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-07-02T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-15",
    "nombre": "Isabel",
    "apellido": "",
    "empresa": "Ciamdeg",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "isabel@ciamdeg.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Financiera | Ciudad: guayaquil | Tipo de Visita: Presencial | Objetivo: Confirmar pago | Resultado: Cancela saldo proxima semana. | Mes: July",
    "assignedTo": "u4",
    "priority": "low",
    "lastContacted": "2025-07-03T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-14",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2025-07-03T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-16",
    "nombre": "Angel,",
    "apellido": "Contadora",
    "empresa": "Loja",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 866,
    "email": "angel@loja.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Gerente | Ciudad: guayaquil | Tipo de Visita: Presencial | Objetivo: Conciliar saldo, pago, nuevo pedido | Resultado: Conciliado el saldo, nc $866 por lamina 7mm, apenas lleguen los contenedores, se libera nuevo pedido. | Mes: July",
    "assignedTo": "u2",
    "priority": "low",
    "lastContacted": "2026-07-03T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-15",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-07-03T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-17",
    "nombre": "Joel",
    "apellido": "",
    "empresa": "Loja",
    "pais": "Ecuador",
    "estado": "cotizacion",
    "valorEstimado": 0,
    "email": "joel@loja.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: asistente | Ciudad: guayaquil | Tipo de Visita: Presencial | Objetivo: Seguimiento | Resultado: Propuesta vinil foil, Pendiente contenedores, solicita mas agilidad en las entregas | Mes: July",
    "assignedTo": "u3",
    "priority": "low",
    "lastContacted": "2025-07-03T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-16",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2025-07-03T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-18",
    "nombre": "Joel",
    "apellido": "",
    "empresa": "Loja",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "joel@loja.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: asistente | Ciudad: guayaquil | Tipo de Visita: Definir compra | Objetivo: Compra contenedores acabados, cielo raso | Mes: February",
    "assignedTo": "u4",
    "priority": "low",
    "lastContacted": "2026-02-24T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-17",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-24T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-19",
    "nombre": "Angel",
    "apellido": "",
    "empresa": "Loja",
    "pais": "Ecuador",
    "estado": "cerrado",
    "valorEstimado": 38000,
    "email": "angel@loja.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Gerente | Ciudad: guayaquil | Tipo de Visita: Aprobacion compra | Objetivo: Orden de compra | Resultado: Aprobada la compra, anticipo u$38,000, pendiente referencias de cielo raso | Mes: February",
    "assignedTo": "u2",
    "priority": "high",
    "lastContacted": "2026-02-24T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-18",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-24T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-20",
    "nombre": "Otto",
    "apellido": "",
    "empresa": "Rooforte",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "otto@rooforte.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Gerente | Ciudad: guayaquil | Tipo de Visita: Presencial | Objetivo: Presentacion | Resultado: Importador de acabados, seguimiento | Mes: February",
    "assignedTo": "u3",
    "priority": "low",
    "lastContacted": "2026-02-24T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-19",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-24T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-21",
    "nombre": "Charlie",
    "apellido": "",
    "empresa": "Dekoliv",
    "pais": "Ecuador",
    "estado": "cerrado",
    "valorEstimado": 0,
    "email": "charlie@dekoliv.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Gerente | Ciudad: guayaquil | Tipo de Visita: Presencial | Objetivo: Acuerdo representacion | Resultado: Se firma acuerdo de representacion en guayaquil, pendiente zonificacion | Mes: February",
    "assignedTo": "u4",
    "priority": "low",
    "lastContacted": "2026-02-24T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-20",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-24T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-22",
    "nombre": "Luis",
    "apellido": "",
    "empresa": "Ciamdeg",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "luis@ciamdeg.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: gerente | Ciudad: guayaquil | Tipo de Visita: Presencial | Objetivo: Orden de compra, anticipo | Resultado: Ya Importo contenedores, nos comprara acabados sin wpc porq viene en transito, incluir 50 foam board | Mes: February",
    "assignedTo": "u2",
    "priority": "low",
    "lastContacted": "2026-02-24T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-21",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-24T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-23",
    "nombre": "Isabel",
    "apellido": "",
    "empresa": "Ciamdeg",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "isabel@ciamdeg.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Financiera | Ciudad: guayaquil | Tipo de Visita: Presencial | Objetivo: Consignacion anticipo | Resultado: Luis le envia el valor a transferir y ella libera el recurso el 2 de marzo | Mes: February",
    "assignedTo": "u3",
    "priority": "low",
    "lastContacted": "2026-02-24T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-22",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-24T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-24",
    "nombre": "Luis",
    "apellido": "Lecaro",
    "empresa": "Ferrocenter",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "luis@ferrocenter.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: compras | Ciudad: guayaquil | Tipo de Visita: Presencial | Objetivo: Presnetacion, | Resultado: Operan en varias ciudades, acabados, tejas | Mes: February",
    "assignedTo": "u4",
    "priority": "low",
    "lastContacted": "2026-02-25T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-23",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-25T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-25",
    "nombre": "Byron",
    "apellido": "",
    "empresa": "Disadecor",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "byron@disadecor.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Propietario | Ciudad: manta | Tipo de Visita: Presencial | Objetivo: Presentacion, ampliar portafolio | Resultado: Maneja todo lo de acabados, ensayemos con el primer contenedor y definios uno mixto | Mes: February",
    "assignedTo": "u2",
    "priority": "low",
    "lastContacted": "2026-02-25T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-24",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-25T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-26",
    "nombre": "Ana",
    "apellido": "maria",
    "empresa": "Disadecor",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "ana@disadecor.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Propietaria | Ciudad: manta | Tipo de Visita: Presencial | Objetivo: Presnetacion, cierre contenedor cielo raso | Resultado: Aprobado contenedor, debe ser 8mm, gira anticipo semana siguiente | Mes: February",
    "assignedTo": "u3",
    "priority": "low",
    "lastContacted": "2026-02-25T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-25",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-25T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-27",
    "nombre": "Clara",
    "apellido": "Tipantiza",
    "empresa": "Immaka",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "clara@immaka.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Compras | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: Presentacion | Resultado: La compradora esta en guayaquil. | Mes: February",
    "assignedTo": "u4",
    "priority": "low",
    "lastContacted": "2026-02-26T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-26",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-26T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-28",
    "nombre": "Fredy",
    "apellido": "Valenzuela",
    "empresa": "Pintulac",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "fredy@pintulac.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Director Comercial | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: Presentacion | Resultado: Maneja la parte comercial, se comparte la informacion para compras | Mes: February",
    "assignedTo": "u2",
    "priority": "low",
    "lastContacted": "2026-02-26T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-27",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-26T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-29",
    "nombre": "Cristian",
    "apellido": "Baranda",
    "empresa": "Acercons",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "cristian@acercons.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Logistica | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: Presentacion | Resultado: Importan tejas, 3 sucursales en quito bodegatumbaco@acercons.com.ec | Mes: February",
    "assignedTo": "u3",
    "priority": "low",
    "lastContacted": "2026-02-26T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-28",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-26T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-30",
    "nombre": "Fabricio",
    "apellido": "Chicaiza",
    "empresa": "Cielo raso del sur",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "fabricio@cielorasodelsur.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Gerente | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: Cierre Negociacion | Resultado: Se pospone proyecto hasta segundo semestre, para las compras porq el mercado esta muy lento por aranceles altos | Mes: February",
    "assignedTo": "u4",
    "priority": "low",
    "lastContacted": "2026-02-26T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-29",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-26T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-31",
    "nombre": "Nixon",
    "apellido": "",
    "empresa": "Proalvid",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "nixon@proalvid.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Gerente | Ciudad: ventanas | Tipo de Visita: Virtual | Objetivo: Presentacion, | Resultado: Importador de aluminio, acabados, tejas, va para la feria, tiene credito a 90 dias con sus proveedores | Mes: February",
    "assignedTo": "u2",
    "priority": "low",
    "lastContacted": "2026-02-26T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-30",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-26T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-32",
    "nombre": "Adilia",
    "apellido": "",
    "empresa": "Renovar Pisos",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "adilia@renovarpisos.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: comercial | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: Presentacion | Resultado: enviar informacion conmacoventas@gmail.com | Mes: February",
    "assignedTo": "u3",
    "priority": "low",
    "lastContacted": "2026-02-26T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-31",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-26T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-33",
    "nombre": "Byron",
    "apellido": "",
    "empresa": "Consprocil",
    "pais": "Ecuador",
    "estado": "cotizacion",
    "valorEstimado": 0,
    "email": "byron@consprocil.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Propietario | Ciudad: Milagro | Tipo de Visita: Virtual | Objetivo: Presentacion | Resultado: Importa acabados, ampliando local, enviar proforma | Mes: February",
    "assignedTo": "u4",
    "priority": "low",
    "lastContacted": "2026-02-27T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-32",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-27T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-34",
    "nombre": "Sandra",
    "apellido": "",
    "empresa": "Sicon",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "sandra@sicon.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Importaciones | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: Compra cielo raso | Resultado: Las muestras son diferentes a las que llegaron, aprobado el contenedor de acabados | Mes: February",
    "assignedTo": "u2",
    "priority": "low",
    "lastContacted": "2026-02-27T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-33",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-27T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-35",
    "nombre": "Bryan",
    "apellido": "",
    "empresa": "Sicon",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "bryan@sicon.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: asistente Importa. | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: Segumiento | Resultado: Sigue inconvenientes con la documentacion | Mes: February",
    "assignedTo": "u3",
    "priority": "low",
    "lastContacted": "2026-02-27T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-34",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-27T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-36",
    "nombre": "Luis",
    "apellido": "",
    "empresa": "Cubiertas y acabados",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "luis@cubiertasyacabados.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: comercial | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: Presentacion | Resultado: Importa teja colonial y acabados compra local administracion@cubiertasyacabados.com.ec enviar presentacion | Mes: February",
    "assignedTo": "u4",
    "priority": "low",
    "lastContacted": "2026-02-27T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-35",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-27T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-37",
    "nombre": "Jorge",
    "apellido": "",
    "empresa": "Piso tex",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "jorge@pisotex.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: comercial | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: Presentacion | Resultado: Importan marca BRIKO. | Mes: February",
    "assignedTo": "u2",
    "priority": "low",
    "lastContacted": "2028-02-28T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-36",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2028-02-28T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-38",
    "nombre": "S/N",
    "apellido": "",
    "empresa": "Top Home",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "contacto@tophome.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: comercial | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: presentacion | Resultado: Filial de piso tex | Mes: February",
    "assignedTo": "u3",
    "priority": "low",
    "lastContacted": "2026-02-28T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-37",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-28T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-39",
    "nombre": "Luis",
    "apellido": "",
    "empresa": "Ciamdeg",
    "pais": "Ecuador",
    "estado": "cotizacion",
    "valorEstimado": 0,
    "email": "luis@ciamdeg.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: gerente | Ciudad: guayaquil | Tipo de Visita: Presencial | Objetivo: Segumiento, orden de compra | Resultado: Proforma 2 contendedores acabados, la novia de luis diana vive en medellin y tienen proyecto montar show room, programar visita a ideo | Mes: January",
    "assignedTo": "u4",
    "priority": "low",
    "lastContacted": "2026-01-19T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-38",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-01-19T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-40",
    "nombre": "Angel",
    "apellido": "",
    "empresa": "Decorfine",
    "pais": "Ecuador",
    "estado": "cotizacion",
    "valorEstimado": 0,
    "email": "angel@decorfine.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Gerente | Ciudad: guayaquil | Tipo de Visita: Presencial | Objetivo: Retoma contacto, proforma | Resultado: Solicita seguir con charlie como asesor, le da confianza, enviara sugerido para proforma | Mes: January",
    "assignedTo": "u2",
    "priority": "low",
    "lastContacted": "2026-01-20T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-39",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-01-20T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-41",
    "nombre": "Joel",
    "apellido": "",
    "empresa": "Loja",
    "pais": "Ecuador",
    "estado": "cotizacion",
    "valorEstimado": 0,
    "email": "joel@loja.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: asistente | Ciudad: guayaquil | Tipo de Visita: Presencial | Objetivo: Retoma contacto, proforma | Resultado: Se seleccionan items para proformas, se actualizara con otros productos para enviar proforma | Mes: January",
    "assignedTo": "u3",
    "priority": "low",
    "lastContacted": "2026-01-20T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-40",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-01-20T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-42",
    "nombre": "charlie",
    "apellido": "",
    "empresa": "Dekoliv",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "charlie@dekoliv.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: gerente | Ciudad: guayaquil | Tipo de Visita: Presencial | Objetivo: Propuesta representative en guayaquil | Resultado: Enviar contrato oficial para firmar. | Mes: January",
    "assignedTo": "u4",
    "priority": "low",
    "lastContacted": "2026-01-20T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-41",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-01-20T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-43",
    "nombre": "Francisco",
    "apellido": "Toral",
    "empresa": "Construgipsum",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "francisco@construgipsum.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: gerente | Ciudad: Cuenca | Tipo de Visita: Presencial | Objetivo: Retoma contacto, proforma | Resultado: Proyecto teja y acabados queda en standby, ya cuadro con los de eternit las diferencias y acabados por el momento no | Mes: January",
    "assignedTo": "u2",
    "priority": "low",
    "lastContacted": "2026-01-21T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-42",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-01-21T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-44",
    "nombre": "Dereck",
    "apellido": "",
    "empresa": "Italpisos",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "dereck@italpisos.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Gerente | Ciudad: Cuenca | Tipo de Visita: Presencial | Objetivo: Presentacion, Oferta Piso SPC | Resultado: Fabricante ceramica 2 de 4 hornos paradas, muy lento el mercado, abastece todo el pais, se ofrece SPC como complementario al negocio. | Mes: January",
    "assignedTo": "u3",
    "priority": "low",
    "lastContacted": "2026-01-21T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-43",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-01-21T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-45",
    "nombre": "Timoleon",
    "apellido": "",
    "empresa": "Italpisos",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "timoleon@italpisos.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Gerente Comercial | Ciudad: Cuenca | Tipo de Visita: Presencial | Objetivo: Visita Show room | Resultado: Evaluara la opcion del SPC en portafolio, lo define gerencia general | Mes: January",
    "assignedTo": "u4",
    "priority": "low",
    "lastContacted": "2026-01-21T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-44",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-01-21T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-46",
    "nombre": "Francisco",
    "apellido": "Carpio",
    "empresa": "Ferreteria Continental",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "francisco@ferreteriacontinental.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: gerente | Ciudad: Cuenca | Tipo de Visita: Presencial | Objetivo: Presentacion, | Resultado: Enfoque ferretero, consumidor medio. | Mes: February",
    "assignedTo": "u2",
    "priority": "low",
    "lastContacted": "2026-02-21T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-45",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-21T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-47",
    "nombre": "Magali",
    "apellido": "",
    "empresa": "Ferreteria el Arenal",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "magali@ferreteriaelarenal.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: gerente | Ciudad: Cuenca | Tipo de Visita: Presencial | Objetivo: Presentacion | Resultado: enfoque ferretero, muy poco de acabados | Mes: February",
    "assignedTo": "u3",
    "priority": "low",
    "lastContacted": "2026-02-21T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-46",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-02-21T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-48",
    "nombre": "Sandra",
    "apellido": "",
    "empresa": "Sicon",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "sandra@sicon.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Importaciones | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: Seguimiento, negocio acabados | Resultado: Salen la linea acabados del portafolio, solo nos compraran cielo raso, enviar muestra H01-H02 Y madera | Mes: January",
    "assignedTo": "u4",
    "priority": "low",
    "lastContacted": "2026-01-22T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-47",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-01-22T12:00:00Z",
        "user": "Sistema"
      }
    ]
  },
  {
    "id": "csv-49",
    "nombre": "Nohemi",
    "apellido": "",
    "empresa": "Sicon",
    "pais": "Ecuador",
    "estado": "contactado",
    "valorEstimado": 0,
    "email": "nohemi@sicon.com",
    "telefono": "+593 99 999 9999",
    "detalles": "Cargo: Mercadeo | Ciudad: Quito | Tipo de Visita: Presencial | Objetivo: Plan mercadeo 2026 | Resultado: Definir apoyo para marketing en 2026, al salir linea acabados se baja la proyeccion. Evaluar con gerencia | Mes: January",
    "assignedTo": "u2",
    "priority": "low",
    "lastContacted": "2026-01-22T12:00:00Z",
    "notas": [],
    "historial": [
      {
        "id": "h-init-48",
        "action": "Visita de control agregada desde CSV",
        "timestamp": "2026-01-22T12:00:00Z",
        "user": "Sistema"
      }
    ]
  }
];
