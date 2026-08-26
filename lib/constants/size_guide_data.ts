// Datos de las 4 guías de tallas, separados de la presentación (ver
// components/tshirts/SizeGuideModal.tsx) para no duplicar JSX entre
// Hombre/Mujer/Niño/Niña — el modal es un único componente que solo cambia
// qué entrada de este registro pinta. Niño/Niña quedan definidos y listos
// para activarse (ver lib/tshirts/size_guide_kind.ts), pero ningún producto
// los resuelve todavía.
export type SizeGuideKey = 'hombre' | 'mujer' | 'niño' | 'niña'

export type SizeGuideMeasurement = {
  title: string
  description: string
}

export type SizeGuideTableColumn = {
  key: string
  label: string
}

export type SizeGuideTableRow = {
  size: string
  values: Record<string, string>
}

export type SizeGuideData = {
  image: { src: string; alt: string }
  measurements: SizeGuideMeasurement[]
  table: {
    title: string
    columns: SizeGuideTableColumn[]
    rows: SizeGuideTableRow[]
  }
}

export const SIZE_GUIDES: Record<SizeGuideKey, SizeGuideData> = {
  hombre: {
    image: { src: '/images/size_guide/man/guide_man.webp', alt: 'Guía de medidas para hombre' },
    measurements: [
      {
        title: 'Pecho',
        description:
          'Relaja ambos brazos a los costados y pasa la cinta métrica por debajo de las axilas, rodeando la zona con mayor volumen de tu torso.',
      },
      {
        title: 'Cintura',
        description:
          'Cruza la cinta métrica alrededor de la zona baja del abdomen donde te abrochas habitualmente los pantalones, calculando aproximadamente 8 centímetros abajo del ombligo.',
      },
      {
        title: 'Cadera',
        description:
          'Junta bien ambos pies y envuelve la cinta métrica en el contorno de la región más ancha y prominente de tus glúteos.',
      },
    ],
    table: {
      title: 'PRENDAS SUPERIORES (CM)',
      columns: [
        { key: 'pecho', label: 'Pecho' },
        { key: 'cintura', label: 'Cintura' },
      ],
      rows: [
        { size: 'XS', values: { pecho: '94-98', cintura: '77-81' } },
        { size: 'S', values: { pecho: '99-102', cintura: '82-86' } },
        { size: 'M', values: { pecho: '103-108', cintura: '87-91' } },
        { size: 'L', values: { pecho: '109-114', cintura: '92-96' } },
        { size: 'XL', values: { pecho: '115-120', cintura: '97-101' } },
        { size: 'XXL', values: { pecho: '+121', cintura: '+102' } },
      ],
    },
  },
  mujer: {
    image: { src: '/images/size_guide/women/guide_women.webp', alt: 'Guía de medidas para mujer' },
    measurements: [
      {
        title: 'Busto',
        description:
          'Baja los brazos de manera natural y rodea con la cinta métrica la zona más prominente del pecho, pasando por debajo de las axilas.',
      },
      {
        title: 'Cintura',
        description:
          'Mide el contorno de tu zona media natural. Para ubicar este sitio, dobla el torso hacia un lado hasta que tu brazo roce la rodilla; el doblez que se crea marca el nivel correcto.',
      },
      {
        title: 'Cintura baja',
        description:
          'Coloca la cinta métrica más abajo, a unos 8 centímetros del ombligo, que es la altura habitual donde usas tus pantalones.',
      },
      {
        title: 'Cadera',
        description:
          'Pasa la cinta alrededor de la parte más ancha y abultada de tu cuerpo situada entre la cintura y las rodillas, calculando unos 20 centímetros por debajo de la cintura.',
      },
    ],
    table: {
      title: 'PRENDAS SUPERIORES (CM)',
      columns: [
        { key: 'busto', label: 'Busto' },
        { key: 'cintura', label: 'Cintura' },
        { key: 'cadera', label: 'Cadera' },
      ],
      rows: [
        { size: 'XS', values: { busto: '84-87', cintura: '64-67', cadera: '90-93' } },
        { size: 'S', values: { busto: '88-91', cintura: '68-71', cadera: '94-97' } },
        { size: 'M', values: { busto: '92-95', cintura: '72-75', cadera: '98-101' } },
        { size: 'L', values: { busto: '96-99', cintura: '76-79', cadera: '102-105' } },
        { size: 'XL', values: { busto: '100-107', cintura: '80-85', cadera: '106-111' } },
        { size: 'XXL', values: { busto: '+108', cintura: '+86', cadera: '+112' } },
      ],
    },
  },
  niña: {
    image: { src: '/images/size_guide/girl/guide_girl.webp', alt: 'Guía de medidas para niña' },
    measurements: [
      {
        title: 'Busto',
        description:
          'Pasa la cinta métrica por debajo de tus axilas y rodea la zona con mayor volumen de tu pecho, manteniendo los brazos abajo y relajados.',
      },
      {
        title: 'Cintura',
        description:
          'Encuentra tu cintura natural doblando el torso de lado hasta que tu mano toque la rodilla; mide exactamente en el pliegue que se marca en tu piel.',
      },
      {
        title: 'Cintura baja',
        description:
          'Coloca la cinta métrica a la altura habitual donde te abrochas los pantalones, lo cual equivale a unos 8 centímetros abajo del ombligo.',
      },
      {
        title: 'Cadera',
        description:
          'Mide el contorno de la parte más ancha y sobresaliente de tus glúteos, un punto que se ubica más o menos a 20 centímetros por debajo de la cintura.',
      },
    ],
    table: {
      title: 'PRENDAS SUPERIORES (CM)',
      columns: [
        { key: 'busto', label: 'Busto' },
        { key: 'cintura', label: 'Cintura' },
        { key: 'cadera', label: 'Cadera' },
      ],
      rows: [
        { size: '4', values: { busto: '58-61', cintura: '54-57', cadera: '64-67' } },
        { size: '6', values: { busto: '62-65', cintura: '58-61', cadera: '68-71' } },
        { size: '8', values: { busto: '66-69', cintura: '62-65', cadera: '72-75' } },
        { size: '10', values: { busto: '70-73', cintura: '66-69', cadera: '76-79' } },
        { size: '12', values: { busto: '74-77', cintura: '70-73', cadera: '80-83' } },
        { size: '14', values: { busto: '78-81', cintura: '74-77', cadera: '84-87' } },
        { size: '16', values: { busto: '+82', cintura: '+78', cadera: '+88' } },
      ],
    },
  },
  niño: {
    image: { src: '/images/size_guide/boy/guide_boy.webp', alt: 'Guía de medidas para niño' },
    measurements: [
      {
        title: 'Pecho',
        description:
          'Deja caer los brazos de forma natural a los costados y rodea el contorno más ancho de tu torso con la cinta, cruzando justo por debajo de las axilas.',
      },
      {
        title: 'Cintura baja',
        description:
          'Pasa la cinta métrica por la zona donde se asienta habitualmente la pretina de tus pantalones, aproximadamente unos 8 centímetros abajo del ombligo.',
      },
      {
        title: 'Cadera',
        description:
          'Colócate de pie con los tobillos unidos y mide la circunferencia de la parte más prominente y con mayor volumen de tus glúteos.',
      },
    ],
    table: {
      title: 'PRENDAS SUPERIORES (CM)',
      columns: [
        { key: 'pecho', label: 'Pecho' },
        { key: 'cintura', label: 'Cintura' },
      ],
      rows: [
        { size: '4', values: { pecho: '57-60', cintura: '54-57' } },
        { size: '6', values: { pecho: '61-64', cintura: '58-61' } },
        { size: '8', values: { pecho: '65-68', cintura: '62-67' } },
        { size: '10', values: { pecho: '69-72', cintura: '68-71' } },
        { size: '12', values: { pecho: '73-76', cintura: '72-75' } },
        { size: '14', values: { pecho: '77-80', cintura: '76-79' } },
        { size: '16', values: { pecho: '+81', cintura: '+80' } },
      ],
    },
  },
}
