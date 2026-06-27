import { useLocales } from 'expo-localization';
import { useCallback } from 'react';

const resources = {
  en: {
    common: {
      notConfigured: 'Not configured',
    },
    auth: {
      email: 'Email',
      enterCredentials: 'Enter your email and password.',
      invalidCredentials: 'Invalid Traccar credentials or server URL.',
      login: 'Log In',
      missingServer: 'Missing EXPO_PUBLIC_TRACCAR_SERVER_URL.',
      missingSessionCookie: 'Traccar did not return a session cookie.',
      password: 'Password',
      restoreSession: 'Restoring session...',
      unableToConnect: 'Unable to connect to Traccar.',
      websocketFailed: 'Connected, but the Traccar websocket failed.',
    },
    map: {
      layers: {
        cycle: 'Cycle',
        hybrid: 'Hybrid',
        humanitarian: 'Humanitarian',
        satellite: 'Satellite',
        standard: 'Standard',
        traffic: 'Traffic',
        transport: 'Transport',
      },
      locations: {
        mainHallDescription: 'Check-in and keynote stage',
        mainHallTitle: 'Main Hall',
        networkingDescription: 'Meetups and partner tables',
        networkingTitle: 'Networking Lounge',
        workshopsDescription: 'Hands-on sessions',
        workshopsTitle: 'Workshop Rooms',
      },
      title: 'Manager map',
    },
    settings: {
      server: 'Traccar server',
      title: 'Settings',
    },
    status: {
      idle: 'Idle',
      moving: 'Moving',
      offline: 'Offline',
      parked: 'Parked',
    },
    tabs: {
      settings: 'Settings',
      vehicles: 'Vehicles',
    },
    vehicles: {
      empty: 'No vehicles loaded yet.',
      fallbackName: 'Vehicle {{id}}',
      noPosition: 'No position',
      speed: '{{speed}} km/h',
      title: 'Vehicles',
    },
  },
  pt: {
    common: {
      notConfigured: 'Nao configurado',
    },
    auth: {
      email: 'Email',
      enterCredentials: 'Introduza o email e a palavra-passe.',
      invalidCredentials: 'Credenciais Traccar ou URL do servidor invalidas.',
      login: 'Entrar',
      missingServer: 'Falta EXPO_PUBLIC_TRACCAR_SERVER_URL.',
      missingSessionCookie: 'O Traccar nao devolveu um cookie de sessao.',
      password: 'Palavra-passe',
      restoreSession: 'A restaurar sessao...',
      unableToConnect: 'Nao foi possivel ligar ao Traccar.',
      websocketFailed: 'Ligado, mas o websocket do Traccar falhou.',
    },
    map: {
      layers: {
        cycle: 'Bicicleta',
        hybrid: 'Hibrido',
        humanitarian: 'Humanitario',
        satellite: 'Satelite',
        standard: 'Padrao',
        traffic: 'Transito',
        transport: 'Transportes',
      },
      locations: {
        mainHallDescription: 'Check-in e palco principal',
        mainHallTitle: 'Sala principal',
        networkingDescription: 'Encontros e bancas de parceiros',
        networkingTitle: 'Zona de networking',
        workshopsDescription: 'Sessoes praticas',
        workshopsTitle: 'Salas de workshops',
      },
      title: 'Mapa do Manager',
    },
    settings: {
      server: 'Servidor Traccar',
      title: 'Definicoes',
    },
    status: {
      idle: 'Ao ralenti',
      moving: 'Em movimento',
      offline: 'Offline',
      parked: 'Estacionado',
    },
    tabs: {
      settings: 'Definicoes',
      vehicles: 'Veiculos',
    },
    vehicles: {
      empty: 'Ainda nao foram carregados veiculos.',
      fallbackName: 'Veiculo {{id}}',
      noPosition: 'Sem posicao',
      speed: '{{speed}} km/h',
      title: 'Veiculos',
    },
  },
} as const;

type Language = keyof typeof resources;
type WidenStrings<TValue> = {
  [TKey in keyof TValue]: TValue[TKey] extends string ? string : WidenStrings<TValue[TKey]>;
};
type Dictionary = WidenStrings<(typeof resources)['en']>;

type DotPrefix<TPrefix extends string, TKey extends string> = TPrefix extends ''
  ? TKey
  : `${TPrefix}.${TKey}`;

type TranslationKey<TObject, TPrefix extends string = ''> = {
  [TKey in keyof TObject & string]: TObject[TKey] extends string
    ? DotPrefix<TPrefix, TKey>
    : TranslationKey<TObject[TKey], DotPrefix<TPrefix, TKey>>;
}[keyof TObject & string];

export type I18nKey = TranslationKey<Dictionary>;

function getTranslationValue(dictionary: Dictionary, key: I18nKey) {
  return key.split('.').reduce<unknown>((value, part) => {
    if (value && typeof value === 'object' && part in value) {
      return (value as Record<string, unknown>)[part];
    }

    return undefined;
  }, dictionary);
}

function interpolate(value: string, params?: Record<string, string | number>) {
  if (!params) {
    return value;
  }

  return Object.entries(params).reduce(
    (nextValue, [key, replacement]) =>
      nextValue.replaceAll(`{{${key}}}`, String(replacement)),
    value
  );
}

function resolveLanguage(languageCode?: string | null): Language {
  return languageCode === 'pt' ? 'pt' : 'en';
}

export function useTranslation() {
  const locales = useLocales();
  const language = resolveLanguage(locales[0]?.languageCode);

  const t = useCallback((key: I18nKey, params?: Record<string, string | number>) => {
    const translatedValue =
      getTranslationValue(resources[language], key) ?? getTranslationValue(resources.en, key);

    if (typeof translatedValue !== 'string') {
      return key;
    }

    return interpolate(translatedValue, params);
  }, [language]);

  return { language, t };
}
