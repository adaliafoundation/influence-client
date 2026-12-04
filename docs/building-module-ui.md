# Building module interface

The module interface is available on the `prospecting` branch. It uses the existing module lifecycle and authorization checks.

## Player workflow

1. Select an operational building and open **Lot Info**.
2. The always-visible **Building Modules** section shows capability metrics, installed modules, pending installations, and numbered empty slots.
3. Choose **Manage building** for the large management pane. Its slot list supports the existing two-, four-, and five-slot buildings.
4. Choose **Explore modules** or **Add module**. The gallery presents one module type at a time; **Previous** and **Next** browse its types.
5. The showcase includes artwork, purpose, installation limits, capability changes, slot use, and construction materials with product thumbnails. Capability percentages compare with the new building baseline, before crew bonuses.
6. **Install module** opens the supply dialog directly for the selected type and slot. Supply materials from one or more inventories and submit installation.
7. Return to the management overview to finish or cancel a pending installation. Installed modules expose removal through the existing recovery dialog and restrictions.

Building upgrades remain disabled. Restoration modules are identified as returning no materials. Read-only viewers can browse modules; submission requires control of the building and permission to withdraw source materials.

## Artwork

Approved images for all 22 module types are bundled in `src/assets/images/modules/`. `BuildingModuleArtwork` provides the centralized source mapping shared by the Lot Info list, management overview and module showcase. Warehouse and tank capacity images are shared by both storage building types. Empty slots retain their existing placeholders. IPFS publication is deferred; when the bundle is available, replace the centralized sources without changing consuming panels.

## Local acceptance

Enter Training. Open Dev Tools with **Ctrl+F10**, then choose **Start Module Lesson**. Open Lot Info for the selected Training Warehouse, manage it, and install Warehouse capacity using both Training Warehouse and Training Supply Depot. Use the existing fast-forward control when needed, finish installation, and verify capacity rises from 750 t to 1,500 t. Check Remove module opens recovery selection.

For the illustrated Extractor, choose **Start Prospecting Lesson** in Dev Tools, then **Open Prospecting** in the guidance. Open Lot Info for that extractor and browse both module types from management.

Automated coverage includes capability aggregation, marginal previews, module selection and slot identity, installation limits, five-slot rows, finish authorization, and existing lifecycle and recovery restrictions.

## Tutorial copy changed for review

“Open Lot Info, choose Manage building, then Explore modules. Choose Warehouse capacity and select Install module. Select your supply inventories, then finish the installation when it is ready.”


## Configurable recipes and recovery inventories

The updated SDK reads installation requirements from its shared configurable process defaults. The live module reader includes the actual contents of each locked material inventory, for installed and pending modules. Recovery previews and recovery-destination product filters use those paid materials, so a later recipe edit cannot change the displayed refund. Training retains and clears material inventories per expansion slot and rejects their use as supply sources.

Deploy with SDK 2.9.0-rc.7 and the matching contract/server release before enabling building modules. Recipe-version fields have been removed. Restart older module-training sessions when testing this reader revision.
