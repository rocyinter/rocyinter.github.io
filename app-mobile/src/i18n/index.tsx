import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export const LANGUAGES = [
  { code: "fr", label: "Français", native: "Français" },
  { code: "en", label: "English", native: "English" },
  { code: "es", label: "Español", native: "Español" },
  { code: "pt", label: "Português", native: "Português" },
  { code: "de", label: "Deutsch", native: "Deutsch" },
  { code: "ar", label: "العربية", native: "العربية" },
  { code: "yo", label: "Yorùbá", native: "Yorùbá" }
] as const;

export type Language = typeof LANGUAGES[number]["code"];

const messages: Record<Language, Record<string, string>> = {
  fr: {
    tagline:"Le commerce, sans frontières.", login:"Connexion", marketplace:"MARKETPLACE INTERNATIONALE",
    discover:"Découvrez les articles", intro:"Des vendeurs et des produits réunis sur une même marketplace.",
    search:"Rechercher un article, une catégorie...", searchAccessibility:"Rechercher dans le catalogue",
    loading:"Chargement du catalogue…", unavailable:"Catalogue indisponible",
    loadError:"Impossible de charger les articles pour le moment. Réessayez.",
    retry:"Réessayer", results:"résultat(s)", recent:"Articles récemment publiés",
    empty:"Aucun article à afficher", tryOther:"Essayez un autre mot-clé.",
    noProducts:"Les nouveaux articles apparaîtront ici dès leur publication.",
    priceConfirm:"Prix à confirmer", article:"Article ROCYINTER", language:"Langue",
    chooseLanguage:"Choisissez la langue de l’application", languageSaved:"Langue enregistrée",
    back:"Retour", emailOrPhone:"E-mail ou numéro de téléphone", password:"Mot de passe",
    signInTitle:"Connectez-vous", signInSubtitle:"Accédez à votre compte acheteur ou vendeur.",
    signInAction:"Se connecter", createAccount:"Créer un compte", noAccount:"Pas encore de compte ?",
    name:"Nom complet", country:"Pays", city:"Ville", phone:"Téléphone",
    optionalEmail:"E-mail (facultatif)", confirmPassword:"Confirmer le mot de passe",
    createTitle:"Créez votre compte", createSubtitle:"Commencez gratuitement sur ROCYINTER.",
    iWant:"Je souhaite", sell:"Vendre", buy:"Acheter", sellerType:"Type de vendeur",
    individual:"Particulier", company:"Entreprise", companyInfo:"Informations de l’entreprise",
    acceptTerms:"J’accepte les Conditions générales d’utilisation de ROCYINTER.",
    createAction:"Créer mon compte", alreadyAccount:"Déjà un compte ? Se connecter",
    enterCredentials:"Renseignez votre adresse e-mail ou votre téléphone et votre mot de passe.",
    genericAuthError:"Identifiants incorrects ou connexion temporairement indisponible."
  },
  en: {
    tagline:"Trade without borders.", login:"Sign in", marketplace:"INTERNATIONAL MARKETPLACE",
    discover:"Discover products", intro:"Sellers and products brought together in one marketplace.",
    search:"Search for a product or category...", searchAccessibility:"Search the catalogue",
    loading:"Loading catalogue…", unavailable:"Catalogue unavailable",
    loadError:"Products cannot be loaded right now. Please try again.",
    retry:"Try again", results:"result(s)", recent:"Recently published products",
    empty:"No products to display", tryOther:"Try another keyword.",
    noProducts:"New products will appear here as soon as they are published.",
    priceConfirm:"Price to be confirmed", article:"ROCYINTER product", language:"Language",
    chooseLanguage:"Choose the app language", languageSaved:"Language saved",
    back:"Back", emailOrPhone:"Email address or phone number", password:"Password",
    signInTitle:"Sign in", signInSubtitle:"Access your buyer or seller account.",
    signInAction:"Sign in", createAccount:"Create account", noAccount:"New to ROCYINTER?",
    name:"Full name", country:"Country", city:"City", phone:"Phone",
    optionalEmail:"Email (optional)", confirmPassword:"Confirm password",
    createTitle:"Create your account", createSubtitle:"Get started for free on ROCYINTER.",
    iWant:"I want to", sell:"Sell", buy:"Buy", sellerType:"Seller type",
    individual:"Individual", company:"Business", companyInfo:"Business information",
    acceptTerms:"I accept ROCYINTER's Terms and Conditions.",
    createAction:"Create account", alreadyAccount:"Already have an account? Sign in",
    enterCredentials:"Enter your email or phone number and password.",
    genericAuthError:"Incorrect details or connection temporarily unavailable."
  },
  es: {
    tagline:"Comercio sin fronteras.", login:"Iniciar sesión", marketplace:"MERCADO INTERNACIONAL",
    discover:"Descubre los productos", intro:"Vendedores y productos reunidos en un solo mercado.",
    search:"Buscar un producto o una categoría...", searchAccessibility:"Buscar en el catálogo",
    loading:"Cargando catálogo…", unavailable:"Catálogo no disponible",
    loadError:"No se pueden cargar los productos. Inténtalo de nuevo.",
    retry:"Reintentar", results:"resultado(s)", recent:"Productos publicados recientemente",
    empty:"No hay productos para mostrar", tryOther:"Prueba otra palabra clave.",
    noProducts:"Los nuevos productos aparecerán aquí cuando se publiquen.",
    priceConfirm:"Precio por confirmar", article:"Producto ROCYINTER", language:"Idioma",
    chooseLanguage:"Elige el idioma de la aplicación", languageSaved:"Idioma guardado",
    back:"Volver", emailOrPhone:"Correo electrónico o teléfono", password:"Contraseña",
    signInTitle:"Iniciar sesión", signInSubtitle:"Accede a tu cuenta de comprador o vendedor.",
    signInAction:"Entrar", createAccount:"Crear cuenta", noAccount:"¿Aún no tienes cuenta?",
    name:"Nombre completo", country:"País", city:"Ciudad", phone:"Teléfono",
    optionalEmail:"Correo electrónico (opcional)", confirmPassword:"Confirmar contraseña",
    createTitle:"Crea tu cuenta", createSubtitle:"Empieza gratis en ROCYINTER.",
    iWant:"Quiero", sell:"Vender", buy:"Comprar", sellerType:"Tipo de vendedor",
    individual:"Particular", company:"Empresa", companyInfo:"Información de la empresa",
    acceptTerms:"Acepto las condiciones generales de ROCYINTER.",
    createAction:"Crear cuenta", alreadyAccount:"¿Ya tienes cuenta? Iniciar sesión",
    enterCredentials:"Introduce tu correo o teléfono y tu contraseña.",
    genericAuthError:"Datos incorrectos o conexión temporalmente no disponible."
  },
  pt: {
    tagline:"Comércio sem fronteiras.", login:"Entrar", marketplace:"MERCADO INTERNACIONAL",
    discover:"Descubra os produtos", intro:"Vendedores e produtos reunidos num só mercado.",
    search:"Pesquisar produto ou categoria...", searchAccessibility:"Pesquisar no catálogo",
    loading:"A carregar o catálogo…", unavailable:"Catálogo indisponível",
    loadError:"Não foi possível carregar os produtos. Tente novamente.",
    retry:"Tentar novamente", results:"resultado(s)", recent:"Produtos publicados recentemente",
    empty:"Nenhum produto para apresentar", tryOther:"Experimente outra palavra-chave.",
    noProducts:"Os novos produtos aparecerão aqui assim que forem publicados.",
    priceConfirm:"Preço a confirmar", article:"Produto ROCYINTER", language:"Idioma",
    chooseLanguage:"Escolha o idioma da aplicação", languageSaved:"Idioma guardado",
    back:"Voltar", emailOrPhone:"E-mail ou número de telefone", password:"Palavra-passe",
    signInTitle:"Iniciar sessão", signInSubtitle:"Aceda à sua conta de comprador ou vendedor.",
    signInAction:"Entrar", createAccount:"Criar conta", noAccount:"Ainda não tem uma conta?",
    name:"Nome completo", country:"País", city:"Cidade", phone:"Telefone",
    optionalEmail:"E-mail (opcional)", confirmPassword:"Confirmar palavra-passe",
    createTitle:"Crie a sua conta", createSubtitle:"Comece gratuitamente na ROCYINTER.",
    iWant:"Quero", sell:"Vender", buy:"Comprar", sellerType:"Tipo de vendedor",
    individual:"Particular", company:"Empresa", companyInfo:"Informações da empresa",
    acceptTerms:"Aceito os Termos e Condições da ROCYINTER.",
    createAction:"Criar conta", alreadyAccount:"Já tem uma conta? Entrar",
    enterCredentials:"Introduza o seu e-mail ou telefone e a palavra-passe.",
    genericAuthError:"Dados incorretos ou ligação temporariamente indisponível."
  },
  de: {
    tagline:"Handel ohne Grenzen.", login:"Anmelden", marketplace:"INTERNATIONALER MARKTPLATZ",
    discover:"Produkte entdecken", intro:"Verkäufer und Produkte an einem gemeinsamen Marktplatz.",
    search:"Produkt oder Kategorie suchen...", searchAccessibility:"Katalog durchsuchen",
    loading:"Katalog wird geladen…", unavailable:"Katalog nicht verfügbar",
    loadError:"Produkte können derzeit nicht geladen werden. Bitte erneut versuchen.",
    retry:"Erneut versuchen", results:"Ergebnis(se)", recent:"Kürzlich veröffentlichte Produkte",
    empty:"Keine Produkte vorhanden", tryOther:"Versuchen Sie einen anderen Suchbegriff.",
    noProducts:"Neue Produkte erscheinen hier, sobald sie veröffentlicht wurden.",
    priceConfirm:"Preis auf Anfrage", article:"ROCYINTER-Produkt", language:"Sprache",
    chooseLanguage:"App-Sprache auswählen", languageSaved:"Sprache gespeichert",
    back:"Zurück", emailOrPhone:"E-Mail-Adresse oder Telefonnummer", password:"Passwort",
    signInTitle:"Anmelden", signInSubtitle:"Greifen Sie auf Ihr Käufer- oder Verkäuferkonto zu.",
    signInAction:"Anmelden", createAccount:"Konto erstellen", noAccount:"Noch kein Konto?",
    name:"Vollständiger Name", country:"Land", city:"Stadt", phone:"Telefon",
    optionalEmail:"E-Mail (optional)", confirmPassword:"Passwort bestätigen",
    createTitle:"Konto erstellen", createSubtitle:"Starten Sie kostenlos bei ROCYINTER.",
    iWant:"Ich möchte", sell:"Verkaufen", buy:"Kaufen", sellerType:"Verkäufertyp",
    individual:"Privatperson", company:"Unternehmen", companyInfo:"Unternehmensangaben",
    acceptTerms:"Ich akzeptiere die Allgemeinen Geschäftsbedingungen von ROCYINTER.",
    createAction:"Konto erstellen", alreadyAccount:"Bereits ein Konto? Anmelden",
    enterCredentials:"Geben Sie Ihre E-Mail oder Telefonnummer und Ihr Passwort ein.",
    genericAuthError:"Falsche Angaben oder Verbindung vorübergehend nicht verfügbar."
  },
  ar: {
    tagline:"تجارة بلا حدود.", login:"تسجيل الدخول", marketplace:"سوق دولي",
    discover:"اكتشف المنتجات", intro:"البائعون والمنتجات في سوق واحد.",
    search:"ابحث عن منتج أو فئة...", searchAccessibility:"البحث في الكتالوج",
    loading:"جارٍ تحميل الكتالوج…", unavailable:"الكتالوج غير متاح",
    loadError:"تعذر تحميل المنتجات الآن. حاول مرة أخرى.",
    retry:"إعادة المحاولة", results:"نتيجة", recent:"المنتجات المنشورة حديثًا",
    empty:"لا توجد منتجات للعرض", tryOther:"جرّب كلمة بحث أخرى.",
    noProducts:"ستظهر المنتجات الجديدة هنا بعد نشرها.",
    priceConfirm:"السعر عند التأكيد", article:"منتج ROCYINTER", language:"اللغة",
    chooseLanguage:"اختر لغة التطبيق", languageSaved:"تم حفظ اللغة",
    back:"رجوع", emailOrPhone:"البريد الإلكتروني أو رقم الهاتف", password:"كلمة المرور",
    signInTitle:"تسجيل الدخول", signInSubtitle:"ادخل إلى حساب المشتري أو البائع.",
    signInAction:"دخول", createAccount:"إنشاء حساب", noAccount:"ليس لديك حساب بعد؟",
    name:"الاسم الكامل", country:"البلد", city:"المدينة", phone:"الهاتف",
    optionalEmail:"البريد الإلكتروني (اختياري)", confirmPassword:"تأكيد كلمة المرور",
    createTitle:"أنشئ حسابك", createSubtitle:"ابدأ مجانًا على ROCYINTER.",
    iWant:"أرغب في", sell:"البيع", buy:"الشراء", sellerType:"نوع البائع",
    individual:"فرد", company:"شركة", companyInfo:"معلومات الشركة",
    acceptTerms:"أوافق على الشروط والأحكام الخاصة بـ ROCYINTER.",
    createAction:"إنشاء حساب", alreadyAccount:"لديك حساب بالفعل؟ تسجيل الدخول",
    enterCredentials:"أدخل بريدك الإلكتروني أو رقم هاتفك وكلمة المرور.",
    genericAuthError:"بيانات غير صحيحة أو الاتصال غير متاح مؤقتًا."
  },
  yo: {
    tagline:"Ìṣòwò láìsí ààlà.", login:"Wọlé", marketplace:"ỌJÀ ÀGBÁYÉ",
    discover:"Ṣàwárí àwọn ọjà", intro:"Àwọn olùtajà àti ọjà ní ibi ọjà kan.",
    search:"Wá ọjà tàbí ẹ̀ka kan...", searchAccessibility:"Wá nínú àkójọ ọjà",
    loading:"Ń ṣí àkójọ ọjà…", unavailable:"Àkójọ ọjà kò sí",
    loadError:"A kò lè ṣí àwọn ọjà báyìí. Jọ̀wọ́ tún gbìyànjú.",
    retry:"Tún gbìyànjú", results:"àbájáde", recent:"Àwọn ọjà tuntun",
    empty:"Kò sí ọjà láti fi hàn", tryOther:"Gbìyànjú ọ̀rọ̀ ìwá mìíràn.",
    noProducts:"Àwọn ọjà tuntun yóò hàn níbí lẹ́yìn tí a bá tẹ̀ wọ́n jáde.",
    priceConfirm:"Iye owó láti fìdí múlẹ̀", article:"Ọjà ROCYINTER", language:"Èdè",
    chooseLanguage:"Yan èdè ìṣàfilọ́lẹ̀", languageSaved:"A ti fi èdè pamọ́",
    back:"Padà", emailOrPhone:"Ímeèlì tàbí nọ́mbà fóònù", password:"Ọ̀rọ̀ aṣínà",
    signInTitle:"Wọlé", signInSubtitle:"Wọlé sí àkọọ́lẹ̀ olùrà tàbí olùtajà rẹ.",
    signInAction:"Wọlé", createAccount:"Ṣẹ̀dá àkọọ́lẹ̀", noAccount:"Ṣé o kò tíì ní àkọọ́lẹ̀?",
    name:"Orúkọ kíkún", country:"Orílẹ̀-èdè", city:"Ìlú", phone:"Fóònù",
    optionalEmail:"Ímeèlì (kò pọn dandan)", confirmPassword:"Jẹ́rìí ọ̀rọ̀ aṣínà",
    createTitle:"Ṣẹ̀dá àkọọ́lẹ̀ rẹ", createSubtitle:"Bẹ̀rẹ̀ lọ́fẹ̀ẹ́ lórí ROCYINTER.",
    iWant:"Mo fẹ́", sell:"Ta", buy:"Ra", sellerType:"Irú olùtajà",
    individual:"Ẹnìkọ̀ọ̀kan", company:"Ilé-iṣẹ́", companyInfo:"Àlàyé ilé-iṣẹ́",
    acceptTerms:"Mo gba àwọn òfin àti ìlànà ROCYINTER.",
    createAction:"Ṣẹ̀dá àkọọ́lẹ̀", alreadyAccount:"O ti ní àkọọ́lẹ̀? Wọlé",
    enterCredentials:"Tẹ ímeèlì tàbí nọ́mbà fóònù rẹ àti ọ̀rọ̀ aṣínà.",
    genericAuthError:"Àlàyé kò tọ́ tàbí ìsopọ̀ kò sí fún ìgbà díẹ̀."
  }
};

type TranslationContextValue = {
  language: Language;
  setLanguage: (language: Language) => Promise<void>;
  t: (key: string) => string;
};

const TranslationContext = createContext<TranslationContextValue | null>(null);

export function TranslationProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>("fr");

  useEffect(() => {
    void AsyncStorage.getItem("rocyinter.mobile.language").then((stored) => {
      if (LANGUAGES.some((item) => item.code === stored)) setLanguageState(stored as Language);
    });
  }, []);

  const setLanguage = useCallback(async (next: Language) => {
    setLanguageState(next);
    await AsyncStorage.setItem("rocyinter.mobile.language", next);
  }, []);

  const value = useMemo<TranslationContextValue>(() => ({
    language,
    setLanguage,
    t: (key) => messages[language][key] ?? messages.fr[key] ?? key
  }), [language, setLanguage]);

  return <TranslationContext.Provider value={value}>{children}</TranslationContext.Provider>;
}

export function useTranslation() {
  const value = useContext(TranslationContext);
  if (!value) throw new Error("TranslationProvider is missing.");
  return value;
}
