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
    genericAuthError:"Identifiants incorrects ou connexion temporairement indisponible.",
    orderTitle:"Commander cet article",quantity:"Quantité",optionOptional:"Option / taille (facultatif)",orderTotal:"Total estimé",orderPay:"Créer la commande et payer",openingPayment:"Préparation du paiement…",orderCreated:"Votre commande a été créée.",paymentOpened:"Le paiement s’est ouvert. Sa confirmation sera vérifiée automatiquement par ROCYINTER.",paymentUnavailable:"La commande existe, mais le paiement n’a pas pu être ouvert. Consultez Mes achats avant de réessayer.",viewPurchases:"Consulter mes achats",signInToOrder:"Connectez-vous pour commander.",invalidQuantity:"Saisissez une quantité entière comprise entre 1 et 1 000.",
    orderFailed:"Impossible de créer la commande. Vérifiez votre compte et réessayez.",
    orderDetails:"Détail de la commande",orderDetailError:"Impossible de charger cette commande.",trackingTitle:"Suivi de livraison",noTracking:"Aucune étape de livraison n’a encore été publiée.",deliveryProofAvailable:"Une preuve de livraison est disponible.",receiptTitle:"Confirmation de réception",receiptRule:"Confirmez uniquement lorsque le transporteur vous a effectivement remis le colis. Cette confirmation n’entraîne pas la libération des fonds.",confirmReceipt:"Confirmer la réception",receiptAlreadyConfirmed:"Vous avez déjà confirmé la réception.",receiptSaved:"Votre confirmation a été enregistrée. Les fonds restent bloqués selon la procédure ROCYINTER.",receiptConfirmError:"La réception ne peut pas être confirmée pour le moment. Vérifiez le statut de livraison ou contactez le support.",refreshOrder:"Actualiser la commande",
    sellerOrdersTitle:"Mes ventes",sellerOrdersSubtitle:"Consultez les commandes reçues et déclarez l’expédition après confirmation du paiement.",sellerEmpty:"Aucune commande reçue pour le moment.",sellerLoadError:"Impossible de charger vos commandes.",buyer:"Acheteur",buyerCity:"Ville de livraison",sellerTotal:"Montant de la commande",sellerStatus:"Statut",carrier:"Transporteur",trackingNumber:"Numéro de colis",otherCarrier:"Nom du transporteur",deliveryPhone:"Téléphone du livreur (facultatif)",shipmentNote:"Note (facultatif)",proofImage:"Preuve d’expédition (facultative)",chooseProof:"Ajouter une photo",removeProof:"Retirer la photo",submitShipment:"Déclarer l’expédition",shipmentSaved:"Expédition déclarée. Le suivi sera ensuite mis à jour par le service logistique.",shipmentError:"Impossible de déclarer l’expédition. Vérifiez les informations et réessayez.",requiredShipping:"Le transporteur et le numéro de colis sont obligatoires.",otherCarrierRequired:"Précisez le nom du transporteur.",proofUnsupported:"Format accepté : JPEG, PNG ou WebP.",proofTooLarge:"La photo ne doit pas dépasser 5 Mo.",paidStatus:"Paiement confirmé",shippedStatus:"Expédiée",pendingPaymentStatus:"En attente de paiement",otherStatus:"En cours de traitement",refreshSellerOrders:"Actualiser mes ventes",
    sellerProductsTitle:"Mes produits",sellerProductsSubtitle:"Gérez vos annonces et leur visibilité sur ROCYINTER.",sellerProductsEmpty:"Vous n’avez encore publié aucun produit.",publishProduct:"Publier un produit",editProduct:"Modifier",deleteProduct:"Supprimer",confirmDeleteProduct:"Voulez-vous vraiment supprimer ce produit ? Cette action est définitive.",productDeleted:"Produit supprimé.",productDeleteError:"Le produit n’a pas pu être supprimé.",onlineStatus:"En ligne",pausedStatus:"En pause — quota gratuit",productName:"Nom du produit",productPrice:"Prix de vente (FCFA)",productCategory:"Catégorie",productCity:"Ville / Pays",productDelivery:"Livraison",productDescription:"Description",productPhotos:"Photos du produit",addPhotos:"Ajouter des photos",photoLimit:"3 photos maximum · 5 Mo chacune",saveProduct:"Enregistrer le produit",productSaved:"Produit enregistré avec succès.",productSaveError:"Impossible d’enregistrer le produit. Vérifiez les informations puis réessayez.",productRequired:"Le nom, le prix et la ville sont obligatoires.",productPriceInvalid:"Le prix doit être un montant entier supérieur à zéro.",productPhotoUnsupported:"Formats acceptés : JPEG, PNG ou WebP.",productPhotoTooLarge:"Chaque photo ne doit pas dépasser 5 Mo.",freeQuotaTitle:"Choisir les 5 produits visibles",freeQuotaRule:"Vous pouvez garder jusqu’à 5 produits en ligne. Les autres seront mis en pause, sans être supprimés.",quotaSave:"Enregistrer ma sélection",quotaSaved:"Sélection enregistrée. Aucun produit n’a été supprimé.",quotaError:"Impossible d’enregistrer la sélection. Réessayez.",quotaLimit:"Le compte gratuit est limité à 5 produits en ligne.",productCount:"produit(s)",
    sellerEmailRequired:"Ajoutez une véritable adresse e-mail à votre compte avant de publier un produit.",pickProofError:"Impossible de sélectionner cette photo.",
    disputeOpen:"Ouvrir un litige",disputeRule:"Ouvrez un litige uniquement si nécessaire. Le serveur vérifiera les conditions et maintiendra les fonds bloqués.",disputeTitle:"Signaler un problème",disputeReason:"Motif",disputeDescription:"Décrivez le problème (10 à 5 000 caractères)",disputeSubmit:"Envoyer le litige",disputeReasonRequired:"Le motif est obligatoire.",disputeDescriptionInvalid:"La description doit contenir entre 10 et 5 000 caractères.",disputeOpened:"Votre litige a été transmis.",disputeError:"Impossible d’ouvrir le litige. Vérifiez les conditions de la commande.",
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
    genericAuthError:"Incorrect details or connection temporarily unavailable.",
    orderTitle:"Order this product",quantity:"Quantity",optionOptional:"Option / size (optional)",orderTotal:"Estimated total",orderPay:"Create order and pay",openingPayment:"Preparing payment…",orderCreated:"Your order has been created.",paymentOpened:"The payment page has opened. ROCYINTER will verify its confirmation automatically.",paymentUnavailable:"The order exists, but payment could not be opened. Check My purchases before trying again.",viewPurchases:"View my purchases",signInToOrder:"Sign in to place an order.",invalidQuantity:"Enter a whole number between 1 and 1,000.",
    orderFailed:"The order could not be created. Check your account and try again.",
    orderDetails:"Order details",orderDetailError:"This order could not be loaded.",trackingTitle:"Delivery tracking",noTracking:"No delivery updates have been published yet.",deliveryProofAvailable:"Delivery evidence is available.",receiptTitle:"Receipt confirmation",receiptRule:"Confirm only after the carrier has physically handed you the parcel. This confirmation does not release the funds.",confirmReceipt:"Confirm receipt",receiptAlreadyConfirmed:"You have already confirmed receipt.",receiptSaved:"Your confirmation has been recorded. Funds remain blocked under ROCYINTER's process.",receiptConfirmError:"Receipt cannot be confirmed right now. Check the delivery status or contact support.",refreshOrder:"Refresh order",
    sellerOrdersTitle:"My sales",sellerOrdersSubtitle:"Review incoming orders and declare shipment after payment is confirmed.",sellerEmpty:"No orders received yet.",sellerLoadError:"Your orders could not be loaded.",buyer:"Buyer",buyerCity:"Delivery city",sellerTotal:"Order amount",sellerStatus:"Status",carrier:"Carrier",trackingNumber:"Parcel tracking number",otherCarrier:"Carrier name",deliveryPhone:"Courier phone (optional)",shipmentNote:"Note (optional)",proofImage:"Shipment evidence (optional)",chooseProof:"Add a photo",removeProof:"Remove photo",submitShipment:"Declare shipment",shipmentSaved:"Shipment declared. The logistics team will update tracking next.",shipmentError:"Shipment could not be declared. Check the details and try again.",requiredShipping:"Carrier and tracking number are required.",otherCarrierRequired:"Enter the carrier name.",proofUnsupported:"Accepted formats: JPEG, PNG or WebP.",proofTooLarge:"The photo must not exceed 5 MB.",paidStatus:"Payment confirmed",shippedStatus:"Shipped",pendingPaymentStatus:"Awaiting payment",otherStatus:"Being processed",refreshSellerOrders:"Refresh my sales",
    sellerProductsTitle:"My products",sellerProductsSubtitle:"Manage your listings and their visibility on ROCYINTER.",sellerProductsEmpty:"You have not published any products yet.",publishProduct:"Publish a product",editProduct:"Edit",deleteProduct:"Delete",confirmDeleteProduct:"Are you sure you want to delete this product? This action is permanent.",productDeleted:"Product deleted.",productDeleteError:"The product could not be deleted.",onlineStatus:"Online",pausedStatus:"Paused — free quota",productName:"Product name",productPrice:"Sale price (XOF)",productCategory:"Category",productCity:"City / Country",productDelivery:"Delivery",productDescription:"Description",productPhotos:"Product photos",addPhotos:"Add photos",photoLimit:"Maximum 3 photos · 5 MB each",saveProduct:"Save product",productSaved:"Product saved successfully.",productSaveError:"The product could not be saved. Check the details and try again.",productRequired:"Name, price and city are required.",productPriceInvalid:"Price must be a whole amount greater than zero.",productPhotoUnsupported:"Accepted formats: JPEG, PNG or WebP.",productPhotoTooLarge:"Each photo must not exceed 5 MB.",freeQuotaTitle:"Choose the 5 visible products",freeQuotaRule:"You can keep up to 5 products online. The others will be paused, not deleted.",quotaSave:"Save selection",quotaSaved:"Selection saved. No product was deleted.",quotaError:"The selection could not be saved. Please try again.",quotaLimit:"The free account is limited to 5 products online.",productCount:"product(s)",
    sellerEmailRequired:"Add a real email address to your account before publishing a product.",pickProofError:"This photo could not be selected.",
    disputeOpen:"Open a dispute",disputeRule:"Open a dispute only when necessary. The server will verify eligibility and keep funds blocked.",disputeTitle:"Report a problem",disputeReason:"Reason",disputeDescription:"Describe the issue (10–5,000 characters)",disputeSubmit:"Submit dispute",disputeReasonRequired:"A reason is required.",disputeDescriptionInvalid:"The description must contain 10 to 5,000 characters.",disputeOpened:"Your dispute has been submitted.",disputeError:"The dispute could not be opened. Check the order requirements.",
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
    genericAuthError:"Datos incorrectos o conexión temporalmente no disponible.",
    orderTitle:"Pedir este producto",quantity:"Cantidad",optionOptional:"Opción / talla (opcional)",orderTotal:"Total estimado",orderPay:"Crear pedido y pagar",openingPayment:"Preparando el pago…",orderCreated:"Tu pedido ha sido creado.",paymentOpened:"Se abrió la página de pago. ROCYINTER verificará automáticamente la confirmación.",paymentUnavailable:"El pedido existe, pero no se pudo abrir el pago. Consulta Mis compras antes de volver a intentarlo.",viewPurchases:"Ver mis compras",signInToOrder:"Inicia sesión para realizar un pedido.",invalidQuantity:"Introduce un número entero entre 1 y 1.000.",
    orderFailed:"No se pudo crear el pedido. Comprueba tu cuenta e inténtalo de nuevo.",
    orderDetails:"Detalles del pedido",orderDetailError:"No se pudo cargar este pedido.",trackingTitle:"Seguimiento de entrega",noTracking:"Aún no se han publicado actualizaciones de entrega.",deliveryProofAvailable:"Hay una prueba de entrega disponible.",receiptTitle:"Confirmación de recepción",receiptRule:"Confirma solo cuando el transportista te haya entregado físicamente el paquete. Esta confirmación no libera los fondos.",confirmReceipt:"Confirmar recepción",receiptAlreadyConfirmed:"Ya has confirmado la recepción.",receiptSaved:"Tu confirmación ha sido registrada. Los fondos siguen bloqueados según el proceso de ROCYINTER.",receiptConfirmError:"No se puede confirmar la recepción ahora. Comprueba el estado de entrega o contacta con soporte.",refreshOrder:"Actualizar pedido",
    sellerOrdersTitle:"Mis ventas",sellerOrdersSubtitle:"Consulta los pedidos recibidos y declara el envío cuando se confirme el pago.",sellerEmpty:"Aún no has recibido pedidos.",sellerLoadError:"No se pudieron cargar tus pedidos.",buyer:"Comprador",buyerCity:"Ciudad de entrega",sellerTotal:"Importe del pedido",sellerStatus:"Estado",carrier:"Transportista",trackingNumber:"Número de seguimiento",otherCarrier:"Nombre del transportista",deliveryPhone:"Teléfono del repartidor (opcional)",shipmentNote:"Nota (opcional)",proofImage:"Prueba de envío (opcional)",chooseProof:"Añadir una foto",removeProof:"Quitar la foto",submitShipment:"Declarar envío",shipmentSaved:"Envío declarado. El equipo logístico actualizará el seguimiento.",shipmentError:"No se pudo declarar el envío. Comprueba los datos e inténtalo de nuevo.",requiredShipping:"El transportista y el número de seguimiento son obligatorios.",otherCarrierRequired:"Indica el nombre del transportista.",proofUnsupported:"Formatos aceptados: JPEG, PNG o WebP.",proofTooLarge:"La foto no debe superar los 5 MB.",paidStatus:"Pago confirmado",shippedStatus:"Enviado",pendingPaymentStatus:"Pendiente de pago",otherStatus:"En tramitación",refreshSellerOrders:"Actualizar mis ventas",
    sellerProductsTitle:"Mis productos",sellerProductsSubtitle:"Gestiona tus anuncios y su visibilidad en ROCYINTER.",sellerProductsEmpty:"Aún no has publicado ningún producto.",publishProduct:"Publicar un producto",editProduct:"Editar",deleteProduct:"Eliminar",confirmDeleteProduct:"¿Seguro que quieres eliminar este producto? Esta acción es definitiva.",productDeleted:"Producto eliminado.",productDeleteError:"No se pudo eliminar el producto.",onlineStatus:"En línea",pausedStatus:"En pausa — cuota gratuita",productName:"Nombre del producto",productPrice:"Precio de venta (XOF)",productCategory:"Categoría",productCity:"Ciudad / País",productDelivery:"Entrega",productDescription:"Descripción",productPhotos:"Fotos del producto",addPhotos:"Añadir fotos",photoLimit:"Máximo 3 fotos · 5 MB cada una",saveProduct:"Guardar producto",productSaved:"Producto guardado correctamente.",productSaveError:"No se pudo guardar el producto. Comprueba los datos e inténtalo de nuevo.",productRequired:"El nombre, el precio y la ciudad son obligatorios.",productPriceInvalid:"El precio debe ser un importe entero mayor que cero.",productPhotoUnsupported:"Formatos aceptados: JPEG, PNG o WebP.",productPhotoTooLarge:"Cada foto no debe superar los 5 MB.",freeQuotaTitle:"Elegir los 5 productos visibles",freeQuotaRule:"Puedes mantener hasta 5 productos en línea. Los demás se pausarán, no se eliminarán.",quotaSave:"Guardar selección",quotaSaved:"Selección guardada. No se eliminó ningún producto.",quotaError:"No se pudo guardar la selección. Inténtalo de nuevo.",quotaLimit:"La cuenta gratuita está limitada a 5 productos en línea.",productCount:"producto(s)",
    sellerEmailRequired:"Añade una dirección de correo electrónico real a tu cuenta antes de publicar un producto.",pickProofError:"No se pudo seleccionar esta foto.",
    disputeOpen:"Abrir una disputa",disputeRule:"Abre una disputa solo si es necesario. El servidor comprobará las condiciones y mantendrá los fondos bloqueados.",disputeTitle:"Informar de un problema",disputeReason:"Motivo",disputeDescription:"Describe el problema (10 a 5.000 caracteres)",disputeSubmit:"Enviar disputa",disputeReasonRequired:"El motivo es obligatorio.",disputeDescriptionInvalid:"La descripción debe tener entre 10 y 5.000 caracteres.",disputeOpened:"Tu disputa ha sido enviada.",disputeError:"No se pudo abrir la disputa. Comprueba las condiciones del pedido.",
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
    genericAuthError:"Dados incorretos ou ligação temporariamente indisponível.",
    orderTitle:"Encomendar este produto",quantity:"Quantidade",optionOptional:"Opção / tamanho (opcional)",orderTotal:"Total estimado",orderPay:"Criar encomenda e pagar",openingPayment:"A preparar o pagamento…",orderCreated:"A sua encomenda foi criada.",paymentOpened:"A página de pagamento foi aberta. A ROCYINTER verificará automaticamente a confirmação.",paymentUnavailable:"A encomenda existe, mas não foi possível abrir o pagamento. Consulte As minhas compras antes de tentar novamente.",viewPurchases:"Ver as minhas compras",signInToOrder:"Inicie sessão para fazer uma encomenda.",invalidQuantity:"Introduza um número inteiro entre 1 e 1.000.",
    orderFailed:"Não foi possível criar a encomenda. Verifique a sua conta e tente novamente.",
    orderDetails:"Detalhes da encomenda",orderDetailError:"Não foi possível carregar esta encomenda.",trackingTitle:"Acompanhamento da entrega",noTracking:"Ainda não foram publicadas atualizações de entrega.",deliveryProofAvailable:"Existe um comprovativo de entrega disponível.",receiptTitle:"Confirmação de receção",receiptRule:"Confirme apenas depois de o transportador lhe entregar fisicamente a encomenda. Esta confirmação não liberta os fundos.",confirmReceipt:"Confirmar receção",receiptAlreadyConfirmed:"Já confirmou a receção.",receiptSaved:"A sua confirmação foi registada. Os fundos permanecem bloqueados segundo o processo ROCYINTER.",receiptConfirmError:"Não é possível confirmar a receção neste momento. Verifique o estado da entrega ou contacte o suporte.",refreshOrder:"Atualizar encomenda",
    sellerOrdersTitle:"As minhas vendas",sellerOrdersSubtitle:"Consulte as encomendas recebidas e declare o envio após a confirmação do pagamento.",sellerEmpty:"Ainda não recebeu encomendas.",sellerLoadError:"Não foi possível carregar as suas encomendas.",buyer:"Comprador",buyerCity:"Cidade de entrega",sellerTotal:"Valor da encomenda",sellerStatus:"Estado",carrier:"Transportadora",trackingNumber:"Número de rastreio",otherCarrier:"Nome da transportadora",deliveryPhone:"Telefone do estafeta (opcional)",shipmentNote:"Nota (opcional)",proofImage:"Comprovativo de envio (opcional)",chooseProof:"Adicionar uma foto",removeProof:"Remover foto",submitShipment:"Declarar envio",shipmentSaved:"Envio declarado. A equipa logística atualizará o acompanhamento.",shipmentError:"Não foi possível declarar o envio. Verifique os dados e tente novamente.",requiredShipping:"A transportadora e o número de rastreio são obrigatórios.",otherCarrierRequired:"Indique o nome da transportadora.",proofUnsupported:"Formatos aceites: JPEG, PNG ou WebP.",proofTooLarge:"A foto não pode exceder 5 MB.",paidStatus:"Pagamento confirmado",shippedStatus:"Enviado",pendingPaymentStatus:"A aguardar pagamento",otherStatus:"Em processamento",refreshSellerOrders:"Atualizar as minhas vendas",
    sellerProductsTitle:"Os meus produtos",sellerProductsSubtitle:"Gira os seus anúncios e a respetiva visibilidade na ROCYINTER.",sellerProductsEmpty:"Ainda não publicou produtos.",publishProduct:"Publicar um produto",editProduct:"Editar",deleteProduct:"Eliminar",confirmDeleteProduct:"Tem a certeza de que pretende eliminar este produto? Esta ação é definitiva.",productDeleted:"Produto eliminado.",productDeleteError:"Não foi possível eliminar o produto.",onlineStatus:"Online",pausedStatus:"Em pausa — quota gratuita",productName:"Nome do produto",productPrice:"Preço de venda (XOF)",productCategory:"Categoria",productCity:"Cidade / País",productDelivery:"Entrega",productDescription:"Descrição",productPhotos:"Fotos do produto",addPhotos:"Adicionar fotos",photoLimit:"Máximo de 3 fotos · 5 MB cada",saveProduct:"Guardar produto",productSaved:"Produto guardado com sucesso.",productSaveError:"Não foi possível guardar o produto. Verifique os dados e tente novamente.",productRequired:"O nome, o preço e a cidade são obrigatórios.",productPriceInvalid:"O preço deve ser um valor inteiro superior a zero.",productPhotoUnsupported:"Formatos aceites: JPEG, PNG ou WebP.",productPhotoTooLarge:"Cada foto não pode exceder 5 MB.",freeQuotaTitle:"Escolher os 5 produtos visíveis",freeQuotaRule:"Pode manter até 5 produtos online. Os restantes serão pausados, não eliminados.",quotaSave:"Guardar seleção",quotaSaved:"Seleção guardada. Nenhum produto foi eliminado.",quotaError:"Não foi possível guardar a seleção. Tente novamente.",quotaLimit:"A conta gratuita está limitada a 5 produtos online.",productCount:"produto(s)",
    sellerEmailRequired:"Adicione um endereço de e-mail real à sua conta antes de publicar um produto.",pickProofError:"Não foi possível selecionar esta foto.",
    disputeOpen:"Abrir disputa",disputeRule:"Abra uma disputa apenas se necessário. O servidor verificará as condições e manterá os fundos bloqueados.",disputeTitle:"Comunicar um problema",disputeReason:"Motivo",disputeDescription:"Descreva o problema (10 a 5.000 caracteres)",disputeSubmit:"Enviar disputa",disputeReasonRequired:"O motivo é obrigatório.",disputeDescriptionInvalid:"A descrição deve ter entre 10 e 5.000 caracteres.",disputeOpened:"A sua disputa foi enviada.",disputeError:"Não foi possível abrir a disputa. Verifique as condições da encomenda.",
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
    genericAuthError:"Falsche Angaben oder Verbindung vorübergehend nicht verfügbar.",
    orderTitle:"Dieses Produkt bestellen",quantity:"Menge",optionOptional:"Option / Größe (optional)",orderTotal:"Geschätzter Gesamtbetrag",orderPay:"Bestellung erstellen und bezahlen",openingPayment:"Zahlung wird vorbereitet…",orderCreated:"Ihre Bestellung wurde erstellt.",paymentOpened:"Die Zahlungsseite wurde geöffnet. ROCYINTER prüft die Bestätigung automatisch.",paymentUnavailable:"Die Bestellung besteht, aber die Zahlung konnte nicht geöffnet werden. Prüfen Sie Meine Käufe, bevor Sie es erneut versuchen.",viewPurchases:"Meine Käufe ansehen",signInToOrder:"Melden Sie sich an, um zu bestellen.",invalidQuantity:"Geben Sie eine ganze Zahl zwischen 1 und 1.000 ein.",
    orderFailed:"Die Bestellung konnte nicht erstellt werden. Prüfen Sie Ihr Konto und versuchen Sie es erneut.",
    orderDetails:"Bestelldetails",orderDetailError:"Diese Bestellung konnte nicht geladen werden.",trackingTitle:"Sendungsverfolgung",noTracking:"Es wurden noch keine Lieferaktualisierungen veröffentlicht.",deliveryProofAvailable:"Ein Liefernachweis ist verfügbar.",receiptTitle:"Empfang bestätigen",receiptRule:"Bestätigen Sie den Empfang erst, wenn der Zusteller Ihnen das Paket tatsächlich übergeben hat. Diese Bestätigung gibt das Geld nicht frei.",confirmReceipt:"Empfang bestätigen",receiptAlreadyConfirmed:"Sie haben den Empfang bereits bestätigt.",receiptSaved:"Ihre Bestätigung wurde gespeichert. Das Geld bleibt gemäß dem ROCYINTER-Verfahren gesperrt.",receiptConfirmError:"Der Empfang kann derzeit nicht bestätigt werden. Prüfen Sie den Lieferstatus oder kontaktieren Sie den Support.",refreshOrder:"Bestellung aktualisieren",
    sellerOrdersTitle:"Meine Verkäufe",sellerOrdersSubtitle:"Prüfen Sie eingegangene Bestellungen und melden Sie den Versand nach bestätigter Zahlung.",sellerEmpty:"Sie haben noch keine Bestellungen erhalten.",sellerLoadError:"Ihre Bestellungen konnten nicht geladen werden.",buyer:"Käufer",buyerCity:"Lieferstadt",sellerTotal:"Bestellbetrag",sellerStatus:"Status",carrier:"Versanddienstleister",trackingNumber:"Sendungsnummer",otherCarrier:"Name des Versanddienstleisters",deliveryPhone:"Telefon des Kuriers (optional)",shipmentNote:"Notiz (optional)",proofImage:"Versandnachweis (optional)",chooseProof:"Foto hinzufügen",removeProof:"Foto entfernen",submitShipment:"Versand melden",shipmentSaved:"Versand gemeldet. Das Logistikteam aktualisiert anschließend die Sendungsverfolgung.",shipmentError:"Der Versand konnte nicht gemeldet werden. Prüfen Sie die Angaben und versuchen Sie es erneut.",requiredShipping:"Versanddienstleister und Sendungsnummer sind erforderlich.",otherCarrierRequired:"Geben Sie den Namen des Versanddienstleisters ein.",proofUnsupported:"Zulässige Formate: JPEG, PNG oder WebP.",proofTooLarge:"Das Foto darf höchstens 5 MB groß sein.",paidStatus:"Zahlung bestätigt",shippedStatus:"Versendet",pendingPaymentStatus:"Zahlung ausstehend",otherStatus:"In Bearbeitung",refreshSellerOrders:"Meine Verkäufe aktualisieren",
    sellerProductsTitle:"Meine Produkte",sellerProductsSubtitle:"Verwalten Sie Ihre Angebote und deren Sichtbarkeit auf ROCYINTER.",sellerProductsEmpty:"Sie haben noch keine Produkte veröffentlicht.",publishProduct:"Produkt veröffentlichen",editProduct:"Bearbeiten",deleteProduct:"Löschen",confirmDeleteProduct:"Möchten Sie dieses Produkt wirklich löschen? Diese Aktion ist endgültig.",productDeleted:"Produkt gelöscht.",productDeleteError:"Das Produkt konnte nicht gelöscht werden.",onlineStatus:"Online",pausedStatus:"Pausiert — kostenloses Kontingent",productName:"Produktname",productPrice:"Verkaufspreis (XOF)",productCategory:"Kategorie",productCity:"Stadt / Land",productDelivery:"Lieferung",productDescription:"Beschreibung",productPhotos:"Produktfotos",addPhotos:"Fotos hinzufügen",photoLimit:"Maximal 3 Fotos · je 5 MB",saveProduct:"Produkt speichern",productSaved:"Produkt erfolgreich gespeichert.",productSaveError:"Das Produkt konnte nicht gespeichert werden. Prüfen Sie die Angaben und versuchen Sie es erneut.",productRequired:"Name, Preis und Stadt sind erforderlich.",productPriceInvalid:"Der Preis muss ein ganzzahliger Betrag größer als null sein.",productPhotoUnsupported:"Zulässige Formate: JPEG, PNG oder WebP.",productPhotoTooLarge:"Jedes Foto darf höchstens 5 MB groß sein.",freeQuotaTitle:"Die 5 sichtbaren Produkte auswählen",freeQuotaRule:"Bis zu 5 Produkte können online bleiben. Die übrigen werden pausiert, nicht gelöscht.",quotaSave:"Auswahl speichern",quotaSaved:"Auswahl gespeichert. Es wurde kein Produkt gelöscht.",quotaError:"Die Auswahl konnte nicht gespeichert werden. Bitte erneut versuchen.",quotaLimit:"Das kostenlose Konto ist auf 5 Online-Produkte begrenzt.",productCount:"Produkt(e)",
    sellerEmailRequired:"Fügen Sie Ihrem Konto eine echte E-Mail-Adresse hinzu, bevor Sie ein Produkt veröffentlichen.",pickProofError:"Dieses Foto konnte nicht ausgewählt werden.",
    disputeOpen:"Streitfall eröffnen",disputeRule:"Eröffnen Sie nur bei Bedarf einen Streitfall. Der Server prüft die Voraussetzungen und hält das Geld gesperrt.",disputeTitle:"Problem melden",disputeReason:"Grund",disputeDescription:"Beschreiben Sie das Problem (10 bis 5.000 Zeichen)",disputeSubmit:"Streitfall senden",disputeReasonRequired:"Ein Grund ist erforderlich.",disputeDescriptionInvalid:"Die Beschreibung muss 10 bis 5.000 Zeichen enthalten.",disputeOpened:"Ihr Streitfall wurde übermittelt.",disputeError:"Der Streitfall konnte nicht eröffnet werden. Prüfen Sie die Bestellbedingungen.",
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
    genericAuthError:"بيانات غير صحيحة أو الاتصال غير متاح مؤقتًا.",
    orderTitle:"اطلب هذا المنتج",quantity:"الكمية",optionOptional:"الخيار / المقاس (اختياري)",orderTotal:"الإجمالي التقديري",orderPay:"إنشاء الطلب والدفع",openingPayment:"جارٍ تجهيز الدفع…",orderCreated:"تم إنشاء طلبك.",paymentOpened:"تم فتح صفحة الدفع. ستتحقق ROCYINTER تلقائيًا من تأكيد الدفع.",paymentUnavailable:"تم إنشاء الطلب، لكن تعذر فتح الدفع. راجع مشترياتي قبل المحاولة مجددًا.",viewPurchases:"عرض مشترياتي",signInToOrder:"سجّل الدخول لإجراء الطلب.",invalidQuantity:"أدخل عددًا صحيحًا بين 1 و1000.",
    orderFailed:"تعذر إنشاء الطلب. تحقق من حسابك وحاول مرة أخرى.",
    orderDetails:"تفاصيل الطلب",orderDetailError:"تعذر تحميل هذا الطلب.",trackingTitle:"تتبع التسليم",noTracking:"لم تُنشر تحديثات التسليم بعد.",deliveryProofAvailable:"إثبات التسليم متاح.",receiptTitle:"تأكيد الاستلام",receiptRule:"أكّد الاستلام فقط بعد أن يسلّمك الناقل الطرد فعليًا. هذا التأكيد لا يؤدي إلى تحرير الأموال.",confirmReceipt:"تأكيد الاستلام",receiptAlreadyConfirmed:"لقد أكدت الاستلام بالفعل.",receiptSaved:"تم تسجيل تأكيدك. تظل الأموال محجوزة وفق إجراءات ROCYINTER.",receiptConfirmError:"يتعذر تأكيد الاستلام الآن. تحقق من حالة التسليم أو اتصل بالدعم.",refreshOrder:"تحديث الطلب",
    sellerOrdersTitle:"مبيعاتي",sellerOrdersSubtitle:"راجع الطلبات الواردة وأعلن الشحن بعد تأكيد الدفع.",sellerEmpty:"لم تتلق أي طلبات بعد.",sellerLoadError:"تعذر تحميل طلباتك.",buyer:"المشتري",buyerCity:"مدينة التسليم",sellerTotal:"قيمة الطلب",sellerStatus:"الحالة",carrier:"شركة النقل",trackingNumber:"رقم التتبع",otherCarrier:"اسم شركة النقل",deliveryPhone:"هاتف المندوب (اختياري)",shipmentNote:"ملاحظة (اختياري)",proofImage:"إثبات الشحن (اختياري)",chooseProof:"إضافة صورة",removeProof:"إزالة الصورة",submitShipment:"تأكيد الشحن",shipmentSaved:"تم إعلان الشحن. سيقوم فريق الخدمات اللوجستية بتحديث التتبع.",shipmentError:"تعذر إعلان الشحن. تحقق من البيانات وحاول مجددًا.",requiredShipping:"شركة النقل ورقم التتبع مطلوبان.",otherCarrierRequired:"يرجى إدخال اسم شركة النقل.",proofUnsupported:"الصيغ المقبولة: JPEG أو PNG أو WebP.",proofTooLarge:"يجب ألا يتجاوز حجم الصورة 5 ميغابايت.",paidStatus:"تم تأكيد الدفع",shippedStatus:"تم الشحن",pendingPaymentStatus:"بانتظار الدفع",otherStatus:"قيد المعالجة",refreshSellerOrders:"تحديث مبيعاتي",
    sellerProductsTitle:"منتجاتي",sellerProductsSubtitle:"أدر إعلاناتك ومدى ظهورها على ROCYINTER.",sellerProductsEmpty:"لم تنشر أي منتجات بعد.",publishProduct:"نشر منتج",editProduct:"تعديل",deleteProduct:"حذف",confirmDeleteProduct:"هل تريد بالتأكيد حذف هذا المنتج؟ هذا الإجراء نهائي.",productDeleted:"تم حذف المنتج.",productDeleteError:"تعذر حذف المنتج.",onlineStatus:"متاح",pausedStatus:"متوقف — الحد المجاني",productName:"اسم المنتج",productPrice:"سعر البيع (XOF)",productCategory:"الفئة",productCity:"المدينة / البلد",productDelivery:"التوصيل",productDescription:"الوصف",productPhotos:"صور المنتج",addPhotos:"إضافة صور",photoLimit:"3 صور كحد أقصى · 5 ميغابايت لكل صورة",saveProduct:"حفظ المنتج",productSaved:"تم حفظ المنتج بنجاح.",productSaveError:"تعذر حفظ المنتج. تحقق من المعلومات وحاول مجددًا.",productRequired:"الاسم والسعر والمدينة مطلوبة.",productPriceInvalid:"يجب أن يكون السعر مبلغًا صحيحًا أكبر من صفر.",productPhotoUnsupported:"الصيغ المقبولة: JPEG أو PNG أو WebP.",productPhotoTooLarge:"يجب ألا يتجاوز حجم كل صورة 5 ميغابايت.",freeQuotaTitle:"اختر المنتجات الخمسة الظاهرة",freeQuotaRule:"يمكنك إبقاء 5 منتجات كحد أقصى متاحة. سيتم إيقاف البقية دون حذفها.",quotaSave:"حفظ الاختيار",quotaSaved:"تم حفظ الاختيار. لم يتم حذف أي منتج.",quotaError:"تعذر حفظ الاختيار. حاول مجددًا.",quotaLimit:"الحساب المجاني محدود بخمسة منتجات متاحة.",productCount:"منتج",
    sellerEmailRequired:"أضف عنوان بريد إلكتروني حقيقيًا إلى حسابك قبل نشر أي منتج.",pickProofError:"تعذر اختيار هذه الصورة.",
    disputeOpen:"فتح نزاع",disputeRule:"افتح نزاعًا عند الحاجة فقط. سيتحقق الخادم من الشروط وستظل الأموال محجوزة.",disputeTitle:"الإبلاغ عن مشكلة",disputeReason:"السبب",disputeDescription:"اشرح المشكلة (من 10 إلى 5000 حرف)",disputeSubmit:"إرسال النزاع",disputeReasonRequired:"السبب مطلوب.",disputeDescriptionInvalid:"يجب أن يتراوح الوصف بين 10 و5000 حرف.",disputeOpened:"تم إرسال النزاع.",disputeError:"تعذر فتح النزاع. تحقق من شروط الطلب.",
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
    genericAuthError:"Àlàyé kò tọ́ tàbí ìsopọ̀ kò sí fún ìgbà díẹ̀.",
    orderTitle:"Pàṣẹ ọjà yìí",quantity:"Iye",optionOptional:"Àṣàyàn / ìwọ̀n (kò pọn dandan)",orderTotal:"Àpapọ̀ owó tí a fojú díwọ̀n",orderPay:"Ṣẹ̀dá àṣẹ kí o sì sanwó",openingPayment:"Ń pèsè ìsanwó…",orderCreated:"A ti ṣẹ̀dá àṣẹ rẹ.",paymentOpened:"Ojú ìwé ìsanwó ti ṣí. ROCYINTER yóò ṣàyẹ̀wò ìmúdájú rẹ̀ láìfọwọ́sí.",paymentUnavailable:"A ti ṣẹ̀dá àṣẹ náà, ṣùgbọ́n a kò lè ṣí ìsanwó. Ṣàyẹ̀wò Àwọn rírà mi kí o tó tún gbìyànjú.",viewPurchases:"Wo àwọn rírà mi",signInToOrder:"Wọlé kí o tó pàṣẹ.",invalidQuantity:"Tẹ iye odidi láàárín 1 sí 1,000.",
    orderFailed:"A kò lè ṣẹ̀dá àṣẹ náà. Ṣàyẹ̀wò àkọọ́lẹ̀ rẹ kí o sì tún gbìyànjú.",
    orderDetails:"Àlàyé àṣẹ",orderDetailError:"A kò lè ṣí àṣẹ yìí.",trackingTitle:"Ìtọ́pinpin ìfijiṣẹ́",noTracking:"A kò tíì tẹ ìròyìn ìfijiṣẹ́ kankan jáde.",deliveryProofAvailable:"Ẹ̀rí ìfijiṣẹ́ wà.",receiptTitle:"Ìmúdájú gbígbà ọjà",receiptRule:"Jẹ́rìí gbígbà ọjà lẹ́yìn tí olùgbé ọjà bá fi í fún ọ ní ọwọ́. Ìmúdájú yìí kò tú owó escrow sílẹ̀.",confirmReceipt:"Jẹ́rìí pé o gba ọjà",receiptAlreadyConfirmed:"O ti jẹ́rìí gbígbà ọjà tẹ́lẹ̀.",receiptSaved:"A ti gba ìmúdájú rẹ. Owó ṣì wà ní ìdènà gẹ́gẹ́ bí ìlànà ROCYINTER.",receiptConfirmError:"A kò lè jẹ́rìí gbígbà ọjà báyìí. Ṣàyẹ̀wò ipò ìfijiṣẹ́ tàbí kàn sí ìrànlọ́wọ́.",refreshOrder:"Tún àṣẹ ṣe",
    sellerOrdersTitle:"Àwọn títà mi",sellerOrdersSubtitle:"Ṣàyẹ̀wò àwọn àṣẹ tó dé, kí o sì kéde ìfìránṣẹ́ lẹ́yìn ìmúdájú owó.",sellerEmpty:"O kò tíì gba àṣẹ kankan.",sellerLoadError:"A kò lè ṣí àwọn àṣẹ rẹ.",buyer:"Olùra",buyerCity:"Ìlú ìfijiṣẹ́",sellerTotal:"Iye àṣẹ",sellerStatus:"Ipò",carrier:"Olùgbé ọjà",trackingNumber:"Nọ́mbà ìtọ́pinpin",otherCarrier:"Orúkọ olùgbé ọjà",deliveryPhone:"Fóònù olùgbé ọjà (kò pọn dandan)",shipmentNote:"Àkọsílẹ̀ (kò pọn dandan)",proofImage:"Ẹ̀rí ìfìránṣẹ́ (kò pọn dandan)",chooseProof:"Fi fọ́tò kún un",removeProof:"Yọ fọ́tò kúrò",submitShipment:"Kéde ìfìránṣẹ́",shipmentSaved:"A ti kéde ìfìránṣẹ́. Ẹgbẹ́ ìrìnnà yóò ṣe àtúnṣe ìtọ́pinpin.",shipmentError:"A kò lè kéde ìfìránṣẹ́ náà. Ṣàyẹ̀wò àlàyé kí o sì tún gbìyànjú.",requiredShipping:"Olùgbé ọjà àti nọ́mbà ìtọ́pinpin ṣe pàtàkì.",otherCarrierRequired:"Tẹ orúkọ olùgbé ọjà sí i.",proofUnsupported:"Àwọn irú fáìlì tí a gbà: JPEG, PNG tàbí WebP.",proofTooLarge:"Fọ́tò kò gbọdọ̀ ju 5 MB lọ.",paidStatus:"A ti jẹ́rìí owó",shippedStatus:"A ti fi ránṣẹ́",pendingPaymentStatus:"Ń dúró de owó",otherStatus:"Ń ṣiṣẹ́ lórí rẹ̀",refreshSellerOrders:"Tún àwọn títà mi ṣe",
    sellerProductsTitle:"Àwọn ọjà mi",sellerProductsSubtitle:"Ṣàkóso àwọn ìpolówó rẹ àti bí wọ́n ṣe ń hàn lórí ROCYINTER.",sellerProductsEmpty:"O kò tíì tẹ ọjà kankan jáde.",publishProduct:"Tẹ ọjà jáde",editProduct:"Ṣàtúnṣe",deleteProduct:"Pa rẹ́",confirmDeleteProduct:"Ṣé o dá ọ lójú pé o fẹ́ pa ọjà yìí rẹ́? Ìgbésẹ̀ yìí kò ṣeé yí padà.",productDeleted:"A ti pa ọjà náà rẹ́.",productDeleteError:"A kò lè pa ọjà náà rẹ́.",onlineStatus:"Ó wà lórí ayélujára",pausedStatus:"Ó wà ní ìsinmi — ààlà ọ̀fẹ́",productName:"Orúkọ ọjà",productPrice:"Iye títà (XOF)",productCategory:"Ẹ̀ka",productCity:"Ìlú / Orílẹ̀-èdè",productDelivery:"Ìfijiṣẹ́",productDescription:"Àpèjúwe",productPhotos:"Àwọn fọ́tò ọjà",addPhotos:"Fi àwọn fọ́tò kún un",photoLimit:"Fọ́tò mẹ́ta péré · 5 MB kọ̀ọ̀kan",saveProduct:"Fi ọjà pamọ́",productSaved:"A ti fi ọjà pamọ́ dáadáa.",productSaveError:"A kò lè fi ọjà pamọ́. Ṣàyẹ̀wò àlàyé kí o sì tún gbìyànjú.",productRequired:"Orúkọ, iye àti ìlú ṣe pàtàkì.",productPriceInvalid:"Iye gbọ́dọ̀ jẹ́ nọ́mbà odidi tó ju òdo lọ.",productPhotoUnsupported:"Àwọn irú fáìlì tí a gbà: JPEG, PNG tàbí WebP.",productPhotoTooLarge:"Fọ́tò kọ̀ọ̀kan kò gbọdọ̀ ju 5 MB lọ.",freeQuotaTitle:"Yan àwọn ọjà márùn-ún tí yóò hàn",freeQuotaRule:"O lè fi ọjà márùn-ún sílẹ̀ lórí ayélujára. A ó fi àwọn yòókù sí ìsinmi, a kò ní pa wọ́n rẹ́.",quotaSave:"Fi yíyan pamọ́",quotaSaved:"A ti fi yíyan pamọ́. A kò pa ọjà kankan rẹ́.",quotaError:"A kò lè fi yíyan pamọ́. Tún gbìyànjú.",quotaLimit:"Àkọọ́lẹ̀ ọ̀fẹ́ ní ààlà ọjà márùn-ún lórí ayélujára.",productCount:"ọjà",
    sellerEmailRequired:"Fi àdírẹ́sì ímeèlì gidi kún àkọọ́lẹ̀ rẹ kí o tó tẹ ọjà jáde.",pickProofError:"A kò lè yan fọ́tò yìí.",
    disputeOpen:"Ṣí àríyànjiyàn",disputeRule:"Ṣí àríyànjiyàn bí ó bá pọndandan. Olùpèsè yóò ṣàyẹ̀wò àṣẹ náà, owó yóò sì wà ní ìdènà.",disputeTitle:"Sọ ìṣòro kan",disputeReason:"Ìdí",disputeDescription:"Ṣàlàyé ìṣòro náà (ààrin lẹ́tà 10 sí 5,000)",disputeSubmit:"Fi àríyànjiyàn ránṣẹ́",disputeReasonRequired:"Ìdí ṣe pàtàkì.",disputeDescriptionInvalid:"Àlàyé gbọ́dọ̀ ní lẹ́tà 10 sí 5,000.",disputeOpened:"A ti fi àríyànjiyàn rẹ ránṣẹ́.",disputeError:"A kò lè ṣí àríyànjiyàn náà. Ṣàyẹ̀wò àwọn ìlànà àṣẹ.",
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
