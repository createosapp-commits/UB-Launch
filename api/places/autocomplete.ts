import {
  handlePlacesAutocomplete,
  type MapsServerRequest,
  type MapsServerResponse
} from "../_googleMapsHandlers.js";

export default async function handler(
  req: MapsServerRequest,
  res: MapsServerResponse
): Promise<void> {
  await handlePlacesAutocomplete(req, res);
}
