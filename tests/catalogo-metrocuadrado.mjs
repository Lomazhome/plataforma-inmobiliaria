// Copia del catálogo oficial de características de Metrocuadrado (GET /rest-catalogue/amenities/?realEstateType=N),
// leído el 30/12/2026. Solo para pruebas: en producción la función lo pide cada vez al portal.
const B = "true|false", PISO = "Cemento|Marmol|Baldosa|Alfombra|Cerámica|Madera|Porcelanato|Laminado|Otro", M2 = "1-9999999.99";
const siNo = (t) => Object.fromEntries(t.trim().split(/\s+/).map((k) => [k, B]));
const EDAD = "Remodelado|Entre 0 y 5 años|Entre 5 y 10 años|Entre 10 y 20 años|Más de 20 años";
const GARAJE = "Propio|Comunal|Servidumbre|Independiente", PARQUEO = "Cubierto|Descubierto|Exterior";
const VIVIENDA = {
  ...siNo(`heater handicappedAccesible greenArea childrenArea bbqArea communityHall coveredGarage gym petsAllowed onMainStreet onSecondaryRoad
    smokingAllowed nearbySupermarket nearbyShoppingCenter nearbyPark nearbyPublicTransport nearbySchoolCollege woodenFloor carpetedFloor tiledFloor
    porcelainTiledFloor fullKitchen americanKitchen serviceBathroom visitorParkingLot utilityRoom golfCage auxiliaryBathroom surveillance gateHouse
    ruralZone shoppingZone residentialZone suitableForChildren nearGymnasium nearHospitals accessWithCardsOrDevices nearIndustrialPark extractor
    nearGardensAndSchools nearBeach nearRestaurants nearNeighborhoodStores lightInTheMorning lightInTheAfternoon loft pantry oven dishwasher roofGarden
    basketballCourt cctv negotiable studyOrLibrary closedComplex laundryArea furnished chimney airConditioned cytophone jacuzzi securityDoors alarm
    panoramicView pool tennisCourt squashCourt soccerField sauna elevator parkingBays`),
  deposits: "1-20", surveillanceType: "0|12hrs|24hrs", parkingType: PARQUEO, lifts: "0-4", view: "Interior|Exterior", builtTime: EDAD, rooms: "0-20",
  bathrooms: "0-20", garages: "0-100", garageType: GARAJE, builtArea: "0-9999999.99", area: M2, kitchenForm: "Lineal|Paralela|Isla|Abierta|En U|En L|Otra",
  dinningRoomType: "Sala Comedor|Comedor Independiente", gasInstallationType: "Natural|Propano|Ninguno", stoveType: "Electrica|Gas|Mixta",
  heaterType: "Gas|Electrico|Caldera|No tiene", terraceOrBalcony: "Ninguno|Terraza|Balcón", terraceOrBalconyArea: M2,
  curtainType: "Con velos|Persianas|Pesadas|Ninguna", floorNumber: "1-999", bedroomFlooringType: PISO, flooringType: PISO, wardrobes: "0-4",
  registrationNumber: "[a-zA-Z1-9][a-zA-Z0-9-]+",
};
const APTO = siNo("terrace inBuilding receptionLobby electricDoor noiseControl thermalControl studio penthouse smokeDetection trashShut smartParking terraceRooftop");
const TIPOS = {
  1: { ...VIVIENDA, ...APTO, ...siNo("solarEnergy twoFamilyHome bodyguardRoom serviceRoom auxiliaryDinningRoom hall duplex walkingCloset") },
  14: { ...VIVIENDA, ...APTO, ...siNo("ecologicalPaths") },
  2: { ...VIVIENDA, ...siNo(`innerGarden garden pedestrianWalkway courtyard greenhouse waterTanks cabin countryHouse chalet walking-closet solarEnergy
    bodyguardRoom serviceRoom auxiliaryDinningRoom hall corner twoFamilyHome`), levels: "1-5", lotArea: M2, width: M2, depth: M2, phoneLines: "1-4", houseType: "Townhouse|Condominio|Tradicional" },
  8: { ...siNo(`hasOffices handicappedAccesible greenArea nearbySupermarket nearbyShoppingCenter nearbyPark nearbyPublicTransport nearbySchoolCollege
    kitchenette visitorParkingLot electricPlant utilityRoom waterTank truckAccess unobstructedHeight restrictedHeight countryside urbanArea trailerDoor
    surveillance publicBathroom fuelPump administrativeOffices gateHouse restaurants ruralZone shoppingZone industrialZone nearGymnasium nearHospitals
    equipped electricGenerator fireSystem accessWithCardsOrDevices nearIndustrialPark scale extractor truckPlatformsRailers electricDoor
    accessDoorForTractor-trailers ventilationSystem negotiable airConditioned alarm smokeDetection parkingBays fireAlarm highResistanceFloor`),
    warehouseType: "Industrial|Almacenamiento|Otro", parkingType: PARQUEO, builtTime: EDAD, bathrooms: "0-20", garages: "0-100", garageType: GARAJE,
    builtArea: "0-9999999.99", area: M2, floorNumber: "1-999", flooringType: PISO },
  15: { ...siNo(`handicappedAccesible greenArea onMainStreet onSecondaryRoad nearbySupermarket nearbyShoppingCenter nearbyPark nearbyPublicTransport
    nearbySchoolCollege ravineBoundary emptyLot negotiable corner`), builtArea: "0-9999999.99", area: M2, lotArea: M2, width: M2, depth: M2, lotType: "Lote vacío|Lote en construcción" },
};
const NOMBRES = { gym: "conGimnasio", suitableForChildren: "aptoParaNinos", elevator: "ascensor", petsAllowed: "sePermitenMascotas", flooringType: "tipoPiso", surveillanceType: "tipoVigilancia" };
export const catalogo = (tipo) => Object.entries(TIPOS[tipo]).map(([amenity, restrictions]) => ({ amenity, required: false, restrictions, name: NOMBRES[amenity] || amenity }));
